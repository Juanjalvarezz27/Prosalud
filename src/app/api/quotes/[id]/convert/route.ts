import { NextResponse, type NextRequest } from "next/server";
import {
  isPlainObject,
  withApiErrorHandling,
  withIdempotency,
} from "@/src/lib/api/http";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { getPermissionDeniedMessage, hasPermission } from "@/src/lib/auth/permissions";
import {
  convertQuoteToDeliveryNote,
  getQuoteConversionPreview,
  type ConvertQuotePayload,
} from "@/src/lib/delivery-notes/service";

interface ConvertRouteParams {
  params: Promise<{ id: string }>;
}

// Vista previa de conversión con detección de cambio de tasa BCV (6.4 / S3)
export async function GET(_request: NextRequest, { params }: ConvertRouteParams) {
  return withApiErrorHandling("api/quotes/[id]/convert GET", async () => {
    const auth = await requireApiPermission("quotes:convert");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const { id } = await params;
    const result = await getQuoteConversionPreview(id);

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ preview: result.data });
  });
}

// Convierte una cotización vigente en nota de entrega atómicamente (6.3 / R4)
export async function POST(request: NextRequest, { params }: ConvertRouteParams) {
  return withApiErrorHandling("api/quotes/[id]/convert POST", async () => {
    const auth = await requireApiPermission("quotes:convert");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const { id } = await params;
    return withIdempotency(request, `quote:convert:${id}`, auth.user.id, async () => {
      const rawText = await request.text().catch(() => "");
      let parsedBody: unknown = {};
      if (rawText.trim() !== "") {
        try {
          parsedBody = JSON.parse(rawText);
        } catch {
          return NextResponse.json(
            { error: "Cuerpo de solicitud inválido." },
            { status: 400 }
          );
        }
        if (!isPlainObject(parsedBody)) {
          return NextResponse.json(
            { error: "Cuerpo de solicitud inválido." },
            { status: 400 }
          );
        }
      }
      const body = parsedBody as ConvertQuotePayload;

      if (
        body.initialPayment &&
        !hasPermission(auth.user.role, "payments:create")
      ) {
        return NextResponse.json(
          { error: getPermissionDeniedMessage("payments:create") },
          { status: 403 }
        );
      }

      const result = await convertQuoteToDeliveryNote(id, body, {
        id: auth.user.id,
        name: auth.user.name,
      });

      if (!result.ok) {
        return NextResponse.json(
          {
            error: result.error,
            preview: result.preview,
          },
          { status: result.status }
        );
      }

      return NextResponse.json({ deliveryNote: result.data }, { status: 201 });
    });
  });
}
