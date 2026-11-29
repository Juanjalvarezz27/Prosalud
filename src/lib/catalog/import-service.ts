import { prisma } from "@/src/lib/prisma";
import type { Prisma } from "@/src/generated/prisma/client";
import { recordAudit, type AuditActor } from "@/src/lib/audit/logger";
import { buildPriceAuditDetail } from "./price-diff";
import { readProductsExcelBuffer } from "./excel-reader";
import {
  paginateImportPlanRows,
  planProductImport,
  type ExistingProductSnapshot,
  type ImportPlanResult,
  type ImportPreviewFilter,
} from "./import-planner";
import { buildImportReport, type ImportApplyReport } from "./import-report";

export type { ImportApplyReport, ImportPreviewFilter };
export { buildImportReport, paginateImportPlanRows };

export async function loadExistingProductsSnapshot(
  tx: Prisma.TransactionClient | typeof prisma = prisma
): Promise<ExistingProductSnapshot[]> {
  const rows = await tx.product.findMany({
    select: {
      id: true,
      description: true,
      normalizedDescription: true,
      priceDivisas: true,
      priceReferencial: true,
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

  const existing = await loadExistingProductsSnapshot();
  const plan = planProductImport(parsed.data.rows, existing);

  return {
    ok: true,
    sheetName: parsed.data.sheetName,
    plan,
  };
}

// Aplica la importación de productos en transacción atómica por lotes con auditoría (3.8 / 3.9)
export async function applyProductsImportFromBuffer(params: {
  buffer: Buffer;
  fileName: string;
  actor: AuditActor;
}): Promise<
  | { ok: true; report: ImportApplyReport }
  | { ok: false; error: string; status: number }
> {
  const parsed = await readProductsExcelBuffer(params.buffer, params.fileName);
  if (!parsed.ok) {
    return parsed;
  }

  const result = await prisma.$transaction(
    async (tx) => {
      const existing = await loadExistingProductsSnapshot(tx);
      const plan = planProductImport(parsed.data.rows, existing);

      const createRows = plan.rows.filter((r) => r.action === "CREATE");
      const updateRows = plan.rows.filter((r) => r.action === "UPDATE");

      // 1. Crear categorías faltantes en lote
      const existingCats = await tx.category.findMany({
        select: { id: true, normalizedName: true },
      });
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

      // 2. Crear productos nuevos en lote (incluyendo incompletos y sin precio según S1)
      if (createRows.length > 0) {
        await tx.product.createMany({
          data: createRows.map((row) => ({
            categoryId: catIdByKey.get(row.normalizedCategoryName)!,
            description: row.description,
            normalizedDescription: row.normalizedDescription,
            priceDivisas: row.priceDivisas,
            priceReferencial: row.priceReferencial,
            priceStatus: row.priceStatus,
            isActive: true,
          })),
          skipDuplicates: true,
        });
      }

      // 3. Actualizar solo productos con cambio de precio y auditar en lote (R14 / 3.9)
      const auditEntries: Prisma.AuditLogCreateManyInput[] = [];
      const CHUNK_SIZE = 25;

      for (let i = 0; i < updateRows.length; i += CHUNK_SIZE) {
        const chunk = updateRows.slice(i, i + CHUNK_SIZE);
        await Promise.all(
          chunk.map((row) =>
            tx.product.update({
              where: { id: row.existingProductId! },
              data: {
                priceDivisas: row.priceDivisas,
                priceReferencial: row.priceReferencial,
                priceStatus: row.priceStatus,
              },
            })
          )
        );
      }

      for (const row of updateRows) {
        if (!row.priceDiff) continue;
        auditEntries.push({
          action: "PRODUCT_PRICE_UPDATED",
          entity: "Product",
          entityId: row.existingProductId,
          detail: buildPriceAuditDetail(row.description, row.priceDiff),
          metadata: {
            source: "EXCEL_IMPORT",
            fileName: params.fileName,
            previousDivisas: row.priceDiff.previousDivisas,
            nextDivisas: row.priceDiff.nextDivisas,
            previousReferencial: row.priceDiff.previousReferencial,
            nextReferencial: row.priceDiff.nextReferencial,
          },
          actorId: params.actor.id,
          actorName: params.actor.name,
        });
      }

      if (auditEntries.length > 0) {
        await tx.auditLog.createMany({ data: auditEntries });
      }

      const report = buildImportReport({
        fileName: params.fileName,
        sheetName: parsed.data.sheetName,
        plan,
        categoriesCreated: missingCats.size,
      });

      await recordAudit({
        tx,
        actor: params.actor,
        action: "PRODUCT_IMPORT_APPLIED",
        entity: "ProductImport",
        detail: `Importó "${params.fileName}": ${report.created} creados, ${report.updated} actualizados, ${report.omitted} omitidos, ${report.errors} errores.`,
        metadata: {
          fileName: report.fileName,
          created: report.created,
          updated: report.updated,
          unchanged: report.unchanged,
          duplicates: report.duplicates,
          errors: report.errors,
          categoriesCreated: report.categoriesCreated,
        },
      });

      return report;
    },
    { timeout: 30_000 }
  );

  return { ok: true, report: result };
}
