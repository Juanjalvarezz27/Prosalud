import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { validateExcelFileMeta } from "@/src/lib/catalog/excel-reader";
import { applyProductsImportFromBuffer } from "@/src/lib/catalog/import-service";

// Aplica la importación masiva de productos en transacción atómica (solo ADMIN, 3.8 / 3.9)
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
  const applied = await applyProductsImportFromBuffer({
    buffer,
    fileName: file.name,
    actor: auth.user,
  });

  if (!applied.ok) {
    return NextResponse.json(
      { error: applied.error },
      { status: applied.status }
    );
  }

  return NextResponse.json({
    ok: true,
    report: applied.report,
  });
}
