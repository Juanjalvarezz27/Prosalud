import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import {
  FiscalServiceError,
  voidFiscalDocument,
} from "@/src/lib/fiscal/service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiPermission("fiscal:void");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      motivoAnulacion?: unknown;
    } | null;

    const documento = await voidFiscalDocument(id, body?.motivoAnulacion, {
      id: auth.user.id,
      name: auth.user.name,
    });

    return NextResponse.json({ documento });
  } catch (err) {
    if (err instanceof FiscalServiceError) {
      return NextResponse.json(
        { error: err.message, field: err.field },
        { status: err.status }
      );
    }
    console.error("[POST /api/fiscal/documentos/[id]/anular]", err);
    return NextResponse.json(
      { error: "No se pudo anular el documento fiscal." },
      { status: 500 }
    );
  }
}
