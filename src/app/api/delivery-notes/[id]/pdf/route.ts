import { NextResponse, type NextRequest } from "next/server";
import { withApiErrorHandling } from "@/src/lib/api/http";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { getCompanySettings } from "@/src/lib/company/service";
import { getDeliveryNoteDetail } from "@/src/lib/delivery-notes/queries";
import { buildDeliveryNotePdf } from "@/src/lib/pdf/delivery-note-pdf";

interface DeliveryNotePdfRouteParams {
  params: Promise<{ id: string }>;
}

// Genera y entrega el PDF oficial de la nota de entrega con valores congelados (8.3)
export async function GET(
  request: NextRequest,
  { params }: DeliveryNotePdfRouteParams
) {
  return withApiErrorHandling("delivery-notes/[id]/pdf GET", async () => {
    const auth = await requireApiPermission("notes:read");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const { id } = await params;
    const [note, company] = await Promise.all([
      getDeliveryNoteDetail(id),
      getCompanySettings(),
    ]);

    if (!note) {
      return NextResponse.json(
        { error: "La nota de entrega no existe." },
        { status: 404 }
      );
    }

    const pdfBytes = await buildDeliveryNotePdf(note, company);
    const download = request.nextUrl.searchParams.get("download") === "1";
    const safeNumber = note.noteNumber.replace(/[^A-Za-z0-9_-]/g, "") || "documento";

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="Nota-${safeNumber}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  });
}
