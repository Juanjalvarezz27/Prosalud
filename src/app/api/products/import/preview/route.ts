import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { validateExcelFileMeta } from "@/src/lib/catalog/excel-reader";
import { previewProductsImportFromBuffer } from "@/src/lib/catalog/import-service";

// Genera vista previa exacta de la importación sin modificar la BD (solo ADMIN, 3.7)
export async function POST(request: NextRequest) {
  const auth = await requireApiPermission("products:import");
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Adjunta un archivo Excel (.xlsx) válido." },
      { status: 400 }
    );
  }

  const metaCheck = validateExcelFileMeta({
    name: file.name,
    size: file.size,
  });
  if (!metaCheck.ok) {
    return NextResponse.json(
      { error: metaCheck.error },
      { status: metaCheck.status }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const preview = await previewProductsImportFromBuffer(buffer, file.name);

  if (!preview.ok) {
    return NextResponse.json(
      { error: preview.error },
      { status: preview.status }
    );
  }

  return NextResponse.json({
    ok: true,
    fileName: file.name,
    sheetName: preview.sheetName,
    summary: preview.plan.summary,
    rows: preview.plan.rows,
  });
}
