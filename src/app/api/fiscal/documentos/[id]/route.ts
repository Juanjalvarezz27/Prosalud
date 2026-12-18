import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import {
  ensureFiscalConfig,
  getFiscalDocumentDetail,
} from "@/src/lib/fiscal/service";

// Solo lectura: una factura fiscal emitida jamás puede editarse ni borrarse (SENIAT)
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiPermission("fiscal:read");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const [documento, configuracion] = await Promise.all([
      getFiscalDocumentDetail(id),
      ensureFiscalConfig(),
    ]);

    if (!documento) {
      return NextResponse.json(
        { error: "Documento fiscal no encontrado." },
        { status: 404 }
      );
    }

    return NextResponse.json({ documento, configuracion });
  } catch (err) {
    console.error("[GET /api/fiscal/documentos/[id]]", err);
    return NextResponse.json(
      { error: "No se pudo consultar el detalle del documento fiscal." },
      { status: 500 }
    );
  }
}
