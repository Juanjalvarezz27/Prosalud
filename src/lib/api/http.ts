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
