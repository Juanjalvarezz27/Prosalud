import { NextResponse, type NextRequest } from "next/server";
import {
  readJsonObject,
  withApiErrorHandling,
  withIdempotency,
} from "@/src/lib/api/http";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { getPermissionDeniedMessage, hasPermission } from "@/src/lib/auth/permissions";
import { listDeliveryNotes } from "@/src/lib/delivery-notes/queries";
import {
  createDirectDeliveryNote,
  type DirectDeliveryNotePayload,
} from "@/src/lib/delivery-notes/service";
import { hasRequestedDiscounts } from "@/src/lib/quotes/validation";

// Listado paginado en servidor de notas de entrega (6.5 / R12)
export async function GET(request: NextRequest) {
  return withApiErrorHandling("api/delivery-notes GET", async () => {
    const auth = await requireApiPermission("notes:read");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const data = await listDeliveryNotes(request.nextUrl.searchParams);
    return NextResponse.json(data);
  });
}

// Emisión directa de nota de entrega sin cotización previa (6.2 / R4)
export async function POST(request: NextRequest) {
  return withApiErrorHandling("api/delivery-notes POST", async () => {
    const auth = await requireApiPermission("notes:create");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    return withIdempotency(request, "delivery-note:create", auth.user.id, async () => {
      const body = (await readJsonObject(request)) as DirectDeliveryNotePayload | null;
      if (!body) {
        return NextResponse.json(
          { error: "Cuerpo de solicitud inválido." },
          { status: 400 }
        );
      }

      if (
        hasRequestedDiscounts(body) &&
        !hasPermission(auth.user.role, "discounts:apply")
      ) {
        return NextResponse.json(
          { error: getPermissionDeniedMessage("discounts:apply") },
          { status: 403 }
        );
      }

      if (
        body.initialPayment &&
        !hasPermission(auth.user.role, "payments:create")
      ) {
        return NextResponse.json(
          { error: getPermissionDeniedMessage("payments:create") },
          { status: 403 }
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
    });
  });
}
