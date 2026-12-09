import { NextResponse, type NextRequest } from "next/server";
import { withApiErrorHandling } from "@/src/lib/api/http";
import { getCompanySettings } from "@/src/lib/company/service";
import {
  getDeliveryNoteDetail,
  getDeliveryNoteDetailByNumber,
} from "@/src/lib/delivery-notes/queries";
import { buildDeliveryNotePdf } from "@/src/lib/pdf/delivery-note-pdf";
import { buildQuotePdf } from "@/src/lib/pdf/quote-pdf";
import {
  getQuoteDetail,
  getQuoteDetailByNumber,
} from "@/src/lib/quotes/queries";
import { verifyPublicDocToken } from "@/src/lib/whatsapp/public-doc-token";

interface PublicDocPdfParams {
  params: Promise<{ token: string }>;
}

// Entrega pública del PDF oficial mediante token HMAC firmado (para enlaces de WhatsApp sin login)
export async function GET(request: NextRequest, { params }: PublicDocPdfParams) {
  return withApiErrorHandling("public/doc/[token]/pdf GET", async () => {
    const { token } = await params;
    const payload = verifyPublicDocToken(token);
    if (!payload) {
      return NextResponse.json(
        { error: "Enlace de documento inválido o expirado." },
        { status: 404 }
      );
    }

    const download = request.nextUrl.searchParams.get("download") === "1";

    if (payload.kind === "quote") {
      const [quote, company] = await Promise.all([
        payload.version === 2
          ? getQuoteDetailByNumber(payload.docNumber)
          : getQuoteDetail(payload.id),
        getCompanySettings(),
      ]);
      if (!quote) {
        return NextResponse.json(
          { error: "La cotización no existe o venció su vigencia de 7 días." },
          { status: 404 }
        );
      }

      const pdfBytes = await buildQuotePdf(quote, company);
      const safeFilename = quote.quoteNumber.replace(/[^A-Za-z0-9_-]/g, "") || "documento";
      return new NextResponse(Buffer.from(pdfBytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeFilename}.pdf"`,
          "Cache-Control": "private, max-age=60",
        },
      });
    }

    const [note, company] = await Promise.all([
      payload.version === 2
        ? getDeliveryNoteDetailByNumber(payload.docNumber)
        : getDeliveryNoteDetail(payload.id),
      getCompanySettings(),
    ]);
    if (!note) {
      return NextResponse.json(
        { error: "La nota de entrega no existe." },
        { status: 404 }
      );
    }

    const pdfBytes = await buildDeliveryNotePdf(note, company);
    const safeNumber = note.noteNumber.replace(/[^A-Za-z0-9_-]/g, "") || "documento";
    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="Nota-${safeNumber}.pdf"`,
        "Cache-Control": "private, max-age=60",
      },
    });
  });
}
