import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import {
  FiscalServiceError,
  recordFiscalPrint,
} from "@/src/lib/fiscal/service";
import type { ModoImpresionFiscal } from "@/src/lib/fiscal/types";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiPermission("fiscal:read");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      modo?: unknown;
    } | null;
    const modo: ModoImpresionFiscal =
      body?.modo === "PREIMPRESO" ? "PREIMPRESO" : "COMPLETO_COPIA";

    await recordFiscalPrint(id, modo, {
      id: auth.user.id,
      name: auth.user.name,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof FiscalServiceError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[POST /api/fiscal/documentos/[id]/impresion]", err);
    return NextResponse.json(
      { error: "No se pudo registrar la auditoría de impresión." },
      { status: 500 }
    );
  }
}
