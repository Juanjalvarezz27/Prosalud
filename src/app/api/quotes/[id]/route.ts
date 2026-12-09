import { NextResponse, type NextRequest } from "next/server";
import { withApiErrorHandling } from "@/src/lib/api/http";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { getPermissionDeniedMessage, hasPermission } from "@/src/lib/auth/permissions";
import { prisma } from "@/src/lib/prisma";
import { getQuotePrefillForBuilder } from "@/src/lib/quotes/prefill";
import { getQuoteDetail } from "@/src/lib/quotes/queries";
import { updateQuote, type QuoteMutationPayload } from "@/src/lib/quotes/service";
import { hasRequestedDiscounts } from "@/src/lib/quotes/validation";

interface QuoteRouteParams {
  params: Promise<{ id: string }>;
}

// Consulta de detalle (y opcionalmente prefill para edición modal) de cotización (5.7)
export async function GET(request: NextRequest, { params }: QuoteRouteParams) {
  return withApiErrorHandling("quotes/[id] GET", async () => {
    const auth = await requireApiPermission("quotes:read");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const { id } = await params;
    const includePrefill = request.nextUrl.searchParams.get("prefill") === "1";

    if (includePrefill) {
      const prefill = await getQuotePrefillForBuilder(id);
      if (!prefill) {
        return NextResponse.json(
          { error: "La cotización no existe o venció su vigencia de 7 días." },
          { status: 404 }
        );
      }
      return NextResponse.json({ quote: prefill.sourceQuote, prefill });
    }

    const quote = await getQuoteDetail(id);
    if (!quote) {
      return NextResponse.json(
        { error: "La cotización no existe o venció su vigencia de 7 días." },
        { status: 404 }
      );
    }

    return NextResponse.json({ quote });
  });
}

// Edición de cotización mientras no haya sido convertida (5.7 / R3)
export async function PATCH(request: NextRequest, { params }: QuoteRouteParams) {
  return withApiErrorHandling("quotes/[id] PATCH", async () => {
    const auth = await requireApiPermission("quotes:create_edit");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const { id } = await params;
    const body = (await request.json().catch(() => null)) as QuoteMutationPayload | null;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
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

    const result = await updateQuote(id, body);

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ quote: result.data });
  });
}

// Eliminación explícita de cotización no convertida (solo ADMIN).
export async function DELETE(_request: NextRequest, { params }: QuoteRouteParams) {
  return withApiErrorHandling("quotes/[id] DELETE", async () => {
    const auth = await requireApiPermission("quotes:delete");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const { id } = await params;
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Quote" WHERE "id" = ${id} FOR UPDATE`;

      const quote = await tx.quote.findUnique({
        where: { id },
        select: { id: true, convertedAt: true },
      });

      if (!quote) return { status: "not_found" as const };
      if (quote.convertedAt) return { status: "converted" as const };

      await tx.quote.delete({ where: { id } });

      return { status: "deleted" as const, quote };
    });

    if (result.status === "not_found") {
      return NextResponse.json(
        { error: "La cotización no existe o ya fue eliminada." },
        { status: 404 }
      );
    }

    if (result.status === "converted") {
      return NextResponse.json(
        {
          error:
            "Las cotizaciones convertidas en nota de entrega son de solo lectura y no pueden eliminarse.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ success: true });
  });
}
