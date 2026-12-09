import { NextResponse, type NextRequest } from "next/server";
import { withApiErrorHandling } from "@/src/lib/api/http";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { getCompanySettings } from "@/src/lib/company/service";
import { buildQuotePdf } from "@/src/lib/pdf/quote-pdf";
import { getQuoteDetail } from "@/src/lib/quotes/queries";

interface QuotePdfRouteParams {
  params: Promise<{ id: string }>;
}

// Genera y entrega el PDF oficial de la cotización con valores congelados (8.2)
export async function GET(request: NextRequest, { params }: QuotePdfRouteParams) {
  return withApiErrorHandling("quotes/[id]/pdf GET", async () => {
    const auth = await requireApiPermission("quotes:read");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const { id } = await params;
    const [quote, company] = await Promise.all([
      getQuoteDetail(id),
      getCompanySettings(),
    ]);

    if (!quote) {
      return NextResponse.json(
        { error: "La cotización no existe o venció su vigencia de 7 días." },
        { status: 404 }
      );
    }

    const pdfBytes = await buildQuotePdf(quote, company);
    const download = request.nextUrl.searchParams.get("download") === "1";
    const safeFilename = quote.quoteNumber.replace(/[^A-Za-z0-9_-]/g, "") || "documento";

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeFilename}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  });
}
