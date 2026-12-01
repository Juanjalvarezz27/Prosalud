import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { listDeliveryNotes } from "@/src/lib/delivery-notes/queries";
import {
  createDirectDeliveryNote,
  type DirectDeliveryNotePayload,
} from "@/src/lib/delivery-notes/service";

// Listado paginado en servidor de notas de entrega (6.5 / R12)
export async function GET(request: NextRequest) {
  const auth = await requireApiPermission("notes:read");
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const data = await listDeliveryNotes(request.nextUrl.searchParams);
  return NextResponse.json(data);
}

// Emisión directa de nota de entrega sin cotización previa (6.2 / R4)
export async function POST(request: NextRequest) {
  const auth = await requireApiPermission("notes:create");
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const body = (await request.json().catch(() => null)) as DirectDeliveryNotePayload | null;
  if (!body) {
    return NextResponse.json(
      { error: "Cuerpo de solicitud inválido." },
      { status: 400 }
    );
  }

  const result = await createDirectDeliveryNote(body, {
    id: auth.user.id,
    name: auth.user.name,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ deliveryNote: result.data }, { status: 201 });
}
