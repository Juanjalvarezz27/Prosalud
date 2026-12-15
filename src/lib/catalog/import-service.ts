import { prisma } from "@/src/lib/prisma";
import type { Prisma } from "@/src/generated/prisma/client";
import { readProductsExcelBuffer, type RawExcelProductRow } from "./excel-reader";
import {
  paginateImportPlanRows,
  planProductImport,
  type ExistingProductSnapshot,
  type ImportPlanResult,
  type ImportPreviewFilter,
} from "./import-planner";
import { buildImportReport, type ImportApplyReport } from "./import-report";
import { normalizeCatalogKey } from "./normalize";

export type { ImportApplyReport, ImportPreviewFilter };
export { buildImportReport, paginateImportPlanRows };

function extractCandidateDescriptions(rawRows: RawExcelProductRow[]): string[] {
  const seen = new Set<string>();
  for (const row of rawRows) {
    const desc = row.rawDescription == null ? "" : String(row.rawDescription);
    const normalized = normalizeCatalogKey(desc);
    if (normalized) seen.add(normalized);
  }
  return Array.from(seen);
}

export async function loadExistingProductsSnapshot(
  tx: Prisma.TransactionClient | typeof prisma = prisma,
  normalizedDescriptions?: string[]
): Promise<ExistingProductSnapshot[]> {
  if (normalizedDescriptions && normalizedDescriptions.length === 0) {
    return [];
  }

  const rows = await tx.product.findMany({
    where: normalizedDescriptions
      ? { normalizedDescription: { in: normalizedDescriptions } }
      : undefined,
    select: {
      id: true,
      description: true,
      normalizedDescription: true,
      priceDivisas: true,
      priceReferencial: true,
      priceReferencialForaneo: true,
      category: {
        select: {
          name: true,
          normalizedName: true,
        },
      },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    categoryName: row.category.name,
    normalizedCategoryName: row.category.normalizedName,
    description: row.description,
    normalizedDescription: row.normalizedDescription,
    priceDivisas: row.priceDivisas ? row.priceDivisas.toFixed(2) : null,
    priceReferencial: row.priceReferencial
      ? row.priceReferencial.toFixed(2)
      : null,
    priceReferencialForaneo: row.priceReferencialForaneo
      ? row.priceReferencialForaneo.toFixed(2)
      : null,
  }));
}

export async function previewProductsImportFromBuffer(
  buffer: Buffer,
  fileName?: string
): Promise<
  | {
      ok: true;
      sheetName: string;
      plan: ImportPlanResult;
    }
  | { ok: false; error: string; status: number }
> {
  const parsed = await readProductsExcelBuffer(buffer, fileName);
  if (!parsed.ok) {
    return parsed;
  }

  const candidateDescriptions = extractCandidateDescriptions(parsed.data.rows);
  const existing = await loadExistingProductsSnapshot(prisma, candidateDescriptions);
  const plan = planProductImport(parsed.data.rows, existing);

  return {
    ok: true,
    sheetName: parsed.data.sheetName,
    plan,
  };
}

// Aplica la importación de productos en transacción atómica por lotes (3.8 / 3.9)
export async function applyProductsImportFromBuffer(params: {
  buffer: Buffer;
  fileName: string;
}): Promise<
  | { ok: true; report: ImportApplyReport }
  | { ok: false; error: string; status: number }
> {
  const parsed = await readProductsExcelBuffer(params.buffer, params.fileName);
  if (!parsed.ok) {
    return parsed;
  }

  const candidateDescriptions = extractCandidateDescriptions(parsed.data.rows);

  const result = await prisma.$transaction(
    async (tx) => {
      const existing = await loadExistingProductsSnapshot(tx, candidateDescriptions);
      const plan = planProductImport(parsed.data.rows, existing);

      const createRows = plan.rows.filter((r) => r.action === "CREATE");
      const updateRows = plan.rows.filter((r) => r.action === "UPDATE");

      // 1. Consultar y crear solo las categorías involucradas en altas nuevas
      const neededCatNames = Array.from(
        new Set(createRows.map((r) => r.normalizedCategoryName))
      );
      const existingCats =
        neededCatNames.length > 0
          ? await tx.category.findMany({
              where: { normalizedName: { in: neededCatNames } },
              select: { id: true, normalizedName: true },
            })
          : [];
      const catIdByKey = new Map(
        existingCats.map((c) => [c.normalizedName, c.id])
      );

      const missingCats = new Map<string, string>();
      for (const row of createRows) {
        if (!catIdByKey.has(row.normalizedCategoryName)) {
          missingCats.set(row.normalizedCategoryName, row.categoryName);
        }
      }

      if (missingCats.size > 0) {
        await tx.category.createMany({
          data: Array.from(missingCats.entries()).map(
            ([normalizedName, name]) => ({
              name,
              normalizedName,
              isActive: true,
            })
          ),
          skipDuplicates: true,
        });

        const reloadedCats = await tx.category.findMany({
          where: {
            normalizedName: { in: Array.from(missingCats.keys()) },
          },
          select: { id: true, normalizedName: true },
        });
        for (const c of reloadedCats) {
          catIdByKey.set(c.normalizedName, c.id);
        }
      }

      // 2. Crear productos nuevos en lotes de 1.000 (evita límite de parámetros de PostgreSQL)
      const CREATE_BATCH_SIZE = 1_000;
      for (let i = 0; i < createRows.length; i += CREATE_BATCH_SIZE) {
        const batch = createRows.slice(i, i + CREATE_BATCH_SIZE);
        await tx.product.createMany({
          data: batch.map((row) => ({
            categoryId: catIdByKey.get(row.normalizedCategoryName)!,
            description: row.description,
            normalizedDescription: row.normalizedDescription,
            priceDivisas: row.priceDivisas,
            priceReferencial: row.priceReferencial,
            priceReferencialForaneo: row.priceReferencialForaneo,
            priceStatus: row.priceStatus,
            isActive: true,
          })),
          skipDuplicates: true,
        });
      }

      // 3. Actualizar solo productos con cambio de precio mediante UNNEST (5 parámetros totales)
      if (updateRows.length > 0) {
        const ids = updateRows.map((row) => row.existingProductId!);
        const pdList = updateRows.map((row) => row.priceDivisas);
        const prList = updateRows.map((row) => row.priceReferencial);
        const pfList = updateRows.map((row) => row.priceReferencialForaneo);
        const psList = updateRows.map((row) => row.priceStatus);

        await tx.$executeRaw`
          UPDATE "Product" AS p
          SET
            "priceDivisas" = v.pd::numeric(14, 2),
            "priceReferencial" = v.pr::numeric(14, 2),
            "priceReferencialForaneo" = v.pf::numeric(14, 2),
            "priceStatus" = v.ps::"ProductPriceStatus",
            "updatedAt" = NOW()
          FROM UNNEST(
            ${ids}::text[],
            ${pdList}::text[],
            ${prList}::text[],
            ${pfList}::text[],
            ${psList}::text[]
          ) AS v(id, pd, pr, pf, ps)
          WHERE p."id" = v.id
        `;
      }

      const report = buildImportReport({
        fileName: params.fileName,
        sheetName: parsed.data.sheetName,
        plan,
        categoriesCreated: missingCats.size,
      });

      return report;
    },
    { timeout: 9_000 }
  );

  return { ok: true, report: result };
}
