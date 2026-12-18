import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import {
  FiscalServiceError,
  saveClientDomicilioFiscal,
} from "@/src/lib/fiscal/service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiPermission("fiscal:create");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      domicilioFiscal?: unknown;
    } | null;

    const result = await saveClientDomicilioFiscal(id, body?.domicilioFiscal);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof FiscalServiceError) {
      return NextResponse.json(
        { error: err.message, field: err.field },
        { status: err.status }
      );
    }
    console.error("[PATCH /api/fiscal/clientes/[id]/domicilio]", err);
    return NextResponse.json(
      { error: "No se pudo guardar el domicilio fiscal del cliente." },
      { status: 500 }
    );
  }
}
