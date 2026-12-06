import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { getDeliveryNoteDetail } from "@/src/lib/delivery-notes/queries";

interface DeliveryNoteRouteParams {
  params: Promise<{ id: string }>;
}

// Consulta de detalle inmutable de nota de entrega (6.5)
export async function GET(_request: NextRequest, { params }: DeliveryNoteRouteParams) {
  const auth = await requireApiPermission("notes:read");
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { id } = await params;
    const deliveryNote = await getDeliveryNoteDetail(id);
    if (!deliveryNote) {
      return NextResponse.json(
        { error: "La nota de entrega no existe." },
        { status: 404 }
      );
    }

    return NextResponse.json({ deliveryNote });
  } catch (err) {
    console.error("[api/delivery-notes/[id]] Error en GET:", err);
    return NextResponse.json(
      { error: "No se pudo consultar la nota de entrega en este momento." },
      { status: 500 }
    );
  }
}
