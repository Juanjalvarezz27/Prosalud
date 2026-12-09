import { NextResponse, type NextRequest } from "next/server";
import { withApiErrorHandling } from "@/src/lib/api/http";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { isMultipartPayloadTooLarge } from "@/src/lib/catalog/excel-reader";
import { validateExcelFileMeta } from "@/src/lib/clients/excel-reader";
import {
  paginateClientImportRows,
  previewClientsImportFromBuffer,
} from "@/src/lib/clients/import-service";

function parsePositiveInt(
  raw: FormDataEntryValue | string | null,
  fallback: number
): number {
  if (typeof raw !== "string") return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : fallback;
}

// Vista previa paginada en servidor para importación de clientes (solo ADMIN, 4.6)
export async function POST(request: NextRequest) {
  return withApiErrorHandling("clients/import/preview POST", async () => {
    const auth = await requireApiPermission("clients:manage");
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

    const metaCheck = validateExcelFileMeta({ name: file.name, size: file.size });
    if (!metaCheck.ok) {
      return NextResponse.json(
        { error: metaCheck.error },
        { status: metaCheck.status }
      );
    }

    const page = parsePositiveInt(
      formData?.get("page") ?? request.nextUrl.searchParams.get("page"),
      1
    );
    const pageSize = parsePositiveInt(
      formData?.get("pageSize") ?? request.nextUrl.searchParams.get("pageSize"),
      20
    );
    const rawAction =
      formData?.get("action") ?? request.nextUrl.searchParams.get("action");
    const action = typeof rawAction === "string" ? rawAction : "ALL";

    const buffer = Buffer.from(await file.arrayBuffer());
    const preview = await previewClientsImportFromBuffer(buffer, file.name);

    if (!preview.ok) {
      return NextResponse.json(
        { error: preview.error },
        { status: preview.status }
      );
    }

    const paginated = paginateClientImportRows(preview.data.plan.rows, {
      page,
      pageSize,
      action,
    });

    return NextResponse.json({
      ok: true,
      fileName: preview.data.fileName,
      sheetName: preview.data.sheetName,
      summary: preview.data.plan.summary,
      action,
      rows: paginated.items,
      pagination: paginated.pagination,
    });
  });
}
