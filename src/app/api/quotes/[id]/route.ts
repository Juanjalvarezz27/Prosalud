import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { recordAudit } from "@/src/lib/audit/logger";
import { prisma } from "@/src/lib/prisma";
import { getQuotePrefillForBuilder } from "@/src/lib/quotes/prefill";
import { getQuoteDetail } from "@/src/lib/quotes/queries";
import { updateQuote, type QuoteMutationPayload } from "@/src/lib/quotes/service";

interface QuoteRouteParams {
  params: Promise<{ id: string }>;
}

// Consulta de detalle (y opcionalmente prefill para edición modal) de cotización (5.7)
export async function GET(request: NextRequest, { params }: QuoteRouteParams) {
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
}

// Edición de cotización mientras no haya sido convertida (5.7 / R3)
export async function PATCH(request: NextRequest, { params }: QuoteRouteParams) {
  const auth = await requireApiPermission("quotes:create_edit");
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await params;
  const body = (await request.json().catch(() => null)) as QuoteMutationPayload | null;
  if (!body) {
    return NextResponse.json(
      { error: "Cuerpo de solicitud inválido." },
      { status: 400 }
    );
  }

  const result = await updateQuote(id, body, {
    id: auth.user.id,
    name: auth.user.name,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ quote: result.data });
}

// Eliminación explícita de cotización no convertida (solo ADMIN) con auditoría.
export async function DELETE(_request: NextRequest, { params }: QuoteRouteParams) {
  const auth = await requireApiPermission("quotes:delete");
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await params;
  const result = await prisma.$transaction(async (tx) => {
    const quote = await tx.quote.findUnique({
      where: { id },
      select: {
        id: true,
        quoteNumber: true,
        clientNameSnapshot: true,
        convertedAt: true,
      },
    });

    if (!quote) return { status: "not_found" as const };
    if (quote.convertedAt) return { status: "converted" as const };

    await tx.quote.delete({ where: { id } });
    await recordAudit({
      tx,
      actor: auth.user,
      action: "QUOTE_DELETED",
      entity: "Quote",
      entityId: quote.id,
      detail: `Eliminó la cotización ${quote.quoteNumber} de ${quote.clientNameSnapshot}.`,
      metadata: {
        quoteNumber: quote.quoteNumber,
        clientName: quote.clientNameSnapshot,
      },
    });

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
          "Las cotizaciones convertidas en nota de entrega son de solo lectura y no pueden eliminarse (R3).",
      },
      { status: 409 }
    );
  }

  return NextResponse.json({ success: true });
}
