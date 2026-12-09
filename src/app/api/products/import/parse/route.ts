import { NextResponse, type NextRequest } from "next/server";
import { withApiErrorHandling } from "@/src/lib/api/http";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import {
  isMultipartPayloadTooLarge,
  readProductsExcelBuffer,
  validateExcelFileMeta,
} from "@/src/lib/catalog/excel-reader";

// Lectura y validación de estructura del archivo Excel de catálogo (solo ADMIN, 3.6 / R18)
export async function POST(request: NextRequest) {
  return withApiErrorHandling("products/import/parse POST", async () => {
    const auth = await requireApiPermission("products:import");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    if (isMultipartPayloadTooLarge(request)) {
      return NextResponse.json(
        { error: "El archivo supera el límite máximo de 5 MB permitido." },
        { status: 413 }
      );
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
    const parsed = await readProductsExcelBuffer(buffer, file.name);

    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: parsed.status });
    }

    return NextResponse.json({
      ok: true,
      fileName: file.name,
      sheetName: parsed.data.sheetName,
      totalDataRows: parsed.data.totalDataRows,
      sampleRows: parsed.data.rows.slice(0, 5),
    });
  });
}
