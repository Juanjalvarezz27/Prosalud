import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { buildFiscalCopyPdf } from "@/src/lib/fiscal/copy-pdf";
import {
  getFiscalDocumentDetail,
  recordFiscalPrint,
} from "@/src/lib/fiscal/service";
import { prisma } from "@/src/lib/prisma";

// Descarga de Copia PDF vectorial real ("COPIA - SIN DERECHO A CRÉDITO FISCAL")
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiPermission("fiscal:read");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const [doc, company] = await Promise.all([
      getFiscalDocumentDetail(id),
      prisma.companySettings.findUnique({
        where: { id: "default" },
        select: { logoDataUrl: true },
      }),
    ]);
    if (!doc) {
      return NextResponse.json(
        { error: "Documento fiscal no encontrado." },
        { status: 404 }
      );
    }

    const pdfBytes = await buildFiscalCopyPdf(doc, company?.logoDataUrl ?? null);
    await recordFiscalPrint(doc.id, "COMPLETO_COPIA", {
      id: auth.user.id,
      name: auth.user.name,
    });

    const filename = `COPIA_${doc.tipoDocumento}_${doc.numeroDocumento}.pdf`;
    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[GET /api/fiscal/documentos/[id]/pdf]", err);
    return NextResponse.json(
      { error: "No se pudo generar la copia PDF del documento fiscal." },
      { status: 500 }
    );
  }
}
