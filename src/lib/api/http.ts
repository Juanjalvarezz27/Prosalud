import { NextResponse } from "next/server";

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
    console.error(`[${context}] Error inesperado:`, err);
    return NextResponse.json(
      { error: "Ocurrió un error interno del servidor. Intenta de nuevo." },
      { status: 500 }
    );
  }
}

interface IdempotencyEntry {
  status: number;
  body: unknown;
  expiresAt: number;
}

const IDEMPOTENCY_TTL_MS = 5 * 60 * 1000;
const MAX_IDEMPOTENCY_ENTRIES = 500;
const completedIdempotency = new Map<string, IdempotencyEntry>();
const inFlightIdempotency = new Map<string, Promise<{ status: number; body: unknown }>>();

function pruneIdempotencyStore(now: number) {
  if (completedIdempotency.size < MAX_IDEMPOTENCY_ENTRIES) return;
  for (const [key, entry] of completedIdempotency) {
    if (entry.expiresAt <= now) completedIdempotency.delete(key);
  }
  while (completedIdempotency.size >= MAX_IDEMPOTENCY_ENTRIES) {
    const oldest = completedIdempotency.keys().next().value;
    if (!oldest) break;
    completedIdempotency.delete(oldest);
  }
}

// Deduplica reintentos o doble clic cuando el cliente envía encabezado Idempotency-Key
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

  const cacheKey = `${scope}:${actorId}:${rawKey}`;
  const now = Date.now();
  const cached = completedIdempotency.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return NextResponse.json(cached.body, { status: cached.status });
  }
  if (cached) {
    completedIdempotency.delete(cacheKey);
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
    if (response.status >= 200 && response.status < 500 && body !== null) {
      pruneIdempotencyStore(Date.now());
      completedIdempotency.set(cacheKey, {
        status: response.status,
        body,
        expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
      });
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
