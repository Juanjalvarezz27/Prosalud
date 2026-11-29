import type { ImportPlanResult, PlannedImportRow } from "./import-planner.ts";

export interface ImportApplyReport {
  fileName: string;
  sheetName: string;
  totalRows: number;
  created: number;
  updated: number;
  unchanged: number;
  duplicates: number;
  omitted: number;
  errors: number;
  categoriesCreated: number;
  issues: Array<{
    rowNumber: number;
    type: "DUPLICATE" | "ERROR";
    categoryName: string;
    description: string;
    reason: string;
  }>;
}

export function buildImportReport(params: {
  fileName: string;
  sheetName: string;
  plan: ImportPlanResult;
  categoriesCreated: number;
}): ImportApplyReport {
  const { summary, rows } = params.plan;
  const issues = rows
    .filter(
      (r): r is PlannedImportRow & { action: "DUPLICATE" | "ERROR" } =>
        r.action === "DUPLICATE" || r.action === "ERROR"
    )
    .map((r) => ({
      rowNumber: r.rowNumber,
      type: r.action,
      categoryName: r.categoryName,
      description: r.description,
      reason: r.reason ?? "Fila omitida",
    }));

  return {
    fileName: params.fileName,
    sheetName: params.sheetName,
    totalRows: summary.totalRows,
    created: summary.toCreate,
    updated: summary.toUpdate,
    unchanged: summary.unchanged,
    duplicates: summary.duplicates,
    omitted: summary.unchanged + summary.duplicates,
    errors: summary.errors,
    categoriesCreated: params.categoriesCreated,
    issues,
  };
}
