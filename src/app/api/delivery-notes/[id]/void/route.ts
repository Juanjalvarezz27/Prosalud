import { NextResponse, type NextRequest } from "next/server";
import { withApiErrorHandling } from "@/src/lib/api/http";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { voidDeliveryNote } from "@/src/lib/delivery-notes/service";

interface VoidRouteParams {
  params: Promise<{ id: string }>;
}

// Anulación de nota de entrega (6.6 / R11 / R12: exclusivo ADMIN con motivo obligatorio)
export async function POST(request: NextRequest, { params }: VoidRouteParams) {
  return withApiErrorHandling("api/delivery-notes/[id]/void POST", async () => {
    const auth = await requireApiPermission("notes:void");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const { id } = await params;
    const body = (await request.json().catch(() => null)) as { reason?: string } | null;

    const result = await voidDeliveryNote(id, body?.reason ?? "", {
      id: auth.user.id,
      name: auth.user.name,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ deliveryNote: result.data });
  });
}
