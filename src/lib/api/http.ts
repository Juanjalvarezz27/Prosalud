import { NextResponse } from "next/server";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../prisma.ts";

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Lee el cuerpo JSON exigiendo objeto plano válido
export async function readJsonObject(
  request: Request
): Promise<Record<string, unknown> | null> {
  const body = await request.json().catch(() => null);
  return isPlainObject(body) ? body : null;
}

// Detecta conflicto de restricción única en Prisma (P2002) bajo concurrencia
export function isPrismaUniqueConflict(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "P2002"
  );
}

export function uniqueConflictResponse(error: string, field?: string) {
  return NextResponse.json(field ? { error, field } : { error }, { status: 409 });
}

// Envuelve Route Handlers para responder JSON uniforme ante fallos imprevistos de BD/red
export async function withApiErrorHandling(
  context: string,
  handler: () => Promise<NextResponse>
): Promise<NextResponse> {
  try {
    return await handler();
  } catch (err) {
    console.error(
      `[${context}] Error inesperado:`,
      err instanceof Error ? err.message : "unknown"
    );
    return NextResponse.json(
      { error: "Ocurrió un error interno del servidor. Intenta de nuevo." },
      { status: 500 }
    );
  }
}

const IDEMPOTENCY_TTL_MS = 5 * 60 * 1000;
const inFlightIdempotency = new Map<string, Promise<{ status: number; body: unknown }>>();

// Deduplica reintentos o doble clic entre instancias serverless usando PostgreSQL (solo respuestas 2xx)
export async function withIdempotency(
  request: Request,
  scope: string,
  actorId: string,
  handler: () => Promise<NextResponse>
): Promise<NextResponse> {
  const rawKey = request.headers.get("idempotency-key")?.trim();
  if (!rawKey || rawKey.length > 128) {
    return handler();
  }

  const cacheKey = `${scope}:${actorId}:${rawKey}`.slice(0, 255);
  const now = new Date();

  try {
    const cached = await prisma.idempotencyRecord.findUnique({
      where: { id: cacheKey },
      select: { status: true, body: true, expiresAt: true },
    });
    if (cached) {
      if (cached.expiresAt > now) {
        return NextResponse.json(cached.body, { status: cached.status });
      }
      void prisma.idempotencyRecord.deleteMany({ where: { id: cacheKey } }).catch(() => {});
    }
  } catch {
    // Si la consulta de idempotencia falla, no bloqueamos la operación principal
  }

  const pending = inFlightIdempotency.get(cacheKey);
  if (pending) {
    const result = await pending;
    return NextResponse.json(result.body, { status: result.status });
  }

  const execution = (async () => {
    const response = await handler();
    const cloned = response.clone();
    const body = (await cloned.json().catch(() => null)) as unknown;
    // Solo cachea respuestas exitosas (2xx) para no congelar errores transitorios 4xx/5xx
    if (response.status >= 200 && response.status < 300 && body !== null) {
      const expiresAt = new Date(Date.now() + IDEMPOTENCY_TTL_MS);
      const jsonBody = body as Prisma.InputJsonValue;
      try {
        await prisma.idempotencyRecord.upsert({
          where: { id: cacheKey },
          create: {
            id: cacheKey,
            status: response.status,
            body: jsonBody,
            expiresAt,
          },
          update: {
            status: response.status,
            body: jsonBody,
            expiresAt,
          },
        });
        if (Math.random() < 0.05) {
          void prisma.idempotencyRecord
            .deleteMany({ where: { expiresAt: { lte: new Date() } } })
            .catch(() => {});
        }
      } catch {
        // Ignora errores de escritura en caché para no romper la respuesta ya confirmada
      }
    }
    return { status: response.status, body };
  })();

  inFlightIdempotency.set(cacheKey, execution);
  try {
    const result = await execution;
    if (result.body === null) {
      return new NextResponse(null, { status: result.status });
    }
    return NextResponse.json(result.body, { status: result.status });
  } finally {
    inFlightIdempotency.delete(cacheKey);
  }
}
