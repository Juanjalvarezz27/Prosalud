import { centsToDecimalString, parseCents, roundHalfUp } from "../money.ts";
import { buildPaginatedResult, type PaginatedResult } from "../pagination.ts";
import type { RawExcelProductRow } from "./excel-reader.ts";
import {
  cleanCatalogText,
  computePriceStatus,
  normalizeCatalogKey,
  type CatalogPriceStatus,
} from "./normalize.ts";
import { compareProductPrices, type PriceChangeComparison } from "./price-diff.ts";

export type ImportRowAction =
  | "CREATE"
  | "UPDATE"
  | "UNCHANGED"
  | "DUPLICATE"
  | "ERROR";

export interface ExistingProductSnapshot {
  id: string;
  categoryName: string;
  normalizedCategoryName: string;
  description: string;
  normalizedDescription: string;
  priceDivisas: string | null;
  priceReferencial: string | null;
  priceReferencialForaneo?: string | null;
}

export interface PlannedImportRow {
  rowNumber: number;
  action: ImportRowAction;
  categoryName: string;
  normalizedCategoryName: string;
  description: string;
  normalizedDescription: string;
  priceDivisas: string | null;
  priceReferencial: string | null;
  priceReferencialForaneo: string | null;
  priceStatus: CatalogPriceStatus;
  existingProductId: string | null;
  priceDiff: PriceChangeComparison | null;
  reason: string | null;
}

export interface ImportPlanSummary {
  totalRows: number;
  toCreate: number;
  createCompleto: number;
  createIncompleto: number;
  createSinPrecio: number;
  toUpdate: number;
  unchanged: number;
  duplicates: number;
  errors: number;
}

export interface ImportPlanResult {
  summary: ImportPlanSummary;
  rows: PlannedImportRow[];
}

const MAX_PRICE_CENTS = 99_999_999_999n;

// Parsea una celda de precio de Excel: vacío o 0 => null (sin precio), negativo o texto => error
export function parseExcelPriceCell(
  raw: unknown,
  fieldLabel: string
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined) {
    return { ok: true, value: null };
  }

  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) {
      return { ok: false, error: `${fieldLabel} no es un número válido.` };
    }
    if (raw < 0) {
      return { ok: false, error: `${fieldLabel} no puede ser negativo.` };
    }
    if (raw === 0) {
      return { ok: true, value: null };
    }
    // Redondeo HALF_UP para absorber ruido binario de punto flotante en celdas Excel
    const scaled4 = BigInt(Math.round(raw * 10_000));
    const cents = roundHalfUp(scaled4, 100n, 0);
    if (cents === 0n) return { ok: true, value: null };
    if (cents > MAX_PRICE_CENTS) {
      return { ok: false, error: `${fieldLabel} excede el monto máximo permitido.` };
    }
    return { ok: true, value: centsToDecimalString(cents) };
  }

  const text = String(raw).trim();
  if (!text) {
    return { ok: true, value: null };
  }

  const cleaned = text.replace(/^\$\s*/, "");
  try {
    const cents = parseCents(cleaned);
    if (cents < 0n) {
      return { ok: false, error: `${fieldLabel} no puede ser negativo.` };
    }
    if (cents === 0n) {
      return { ok: true, value: null };
    }
    if (cents > MAX_PRICE_CENTS) {
      return { ok: false, error: `${fieldLabel} excede el monto máximo permitido.` };
    }
    return { ok: true, value: centsToDecimalString(cents) };
  } catch {
    return { ok: false, error: `${fieldLabel} no es numérico ("${text}").` };
  }
}

export function buildProductCompositeKey(
  normalizedCategoryName: string,
  normalizedDescription: string
): string {
  return `${normalizedCategoryName}::${normalizedDescription}`;
}

// Planifica creación, actualización, duplicados y errores antes de tocar la BD (3.7 / 3.8)
export function planProductImport(
  rawRows: RawExcelProductRow[],
  existingProducts: ExistingProductSnapshot[]
): ImportPlanResult {
  const existingMap = new Map<string, ExistingProductSnapshot>();
  for (const item of existingProducts) {
    existingMap.set(
      buildProductCompositeKey(
        item.normalizedCategoryName,
        item.normalizedDescription
      ),
      item
    );
  }

  const seenKeys = new Set<string>();
  const rows: PlannedImportRow[] = [];

  const summary: ImportPlanSummary = {
    totalRows: rawRows.length,
    toCreate: 0,
    createCompleto: 0,
    createIncompleto: 0,
    createSinPrecio: 0,
    toUpdate: 0,
    unchanged: 0,
    duplicates: 0,
    errors: 0,
  };

  for (const raw of rawRows) {
    const categoryName =
      raw.rawCategory === null || raw.rawCategory === undefined
        ? ""
        : cleanCatalogText(String(raw.rawCategory));
    const description =
      raw.rawDescription === null || raw.rawDescription === undefined
        ? ""
        : cleanCatalogText(String(raw.rawDescription));

    if (categoryName.length < 2 || categoryName.length > 120) {
      summary.errors += 1;
      rows.push({
        rowNumber: raw.rowNumber,
        action: "ERROR",
        categoryName,
        normalizedCategoryName: "",
        description,
        normalizedDescription: "",
        priceDivisas: null,
        priceReferencial: null,
        priceReferencialForaneo: null,
        priceStatus: "SIN_PRECIO",
        existingProductId: null,
        priceDiff: null,
        reason: categoryName
          ? "La categoría debe tener entre 2 y 120 caracteres."
          : "Sin categoría.",
      });
      continue;
    }

    if (description.length < 2 || description.length > 250) {
      summary.errors += 1;
      rows.push({
        rowNumber: raw.rowNumber,
        action: "ERROR",
        categoryName,
        normalizedCategoryName: normalizeCatalogKey(categoryName),
        description,
        normalizedDescription: "",
        priceDivisas: null,
        priceReferencial: null,
        priceReferencialForaneo: null,
        priceStatus: "SIN_PRECIO",
        existingProductId: null,
        priceDiff: null,
        reason: description
          ? "La descripción debe tener entre 2 y 250 caracteres."
          : "Sin descripción.",
      });
      continue;
    }

    const divisasRes = parseExcelPriceCell(raw.rawDivisas, "PVP Divisas ($)");
    if (!divisasRes.ok) {
      summary.errors += 1;
      rows.push({
        rowNumber: raw.rowNumber,
        action: "ERROR",
        categoryName,
        normalizedCategoryName: normalizeCatalogKey(categoryName),
        description,
        normalizedDescription: normalizeCatalogKey(description),
        priceDivisas: null,
        priceReferencial: null,
        priceReferencialForaneo: null,
        priceStatus: "SIN_PRECIO",
        existingProductId: null,
        priceDiff: null,
        reason: divisasRes.error,
      });
      continue;
    }

    const refRes = parseExcelPriceCell(raw.rawReferencial, "PVP Bs ($)");
    if (!refRes.ok) {
      summary.errors += 1;
      rows.push({
        rowNumber: raw.rowNumber,
        action: "ERROR",
        categoryName,
        normalizedCategoryName: normalizeCatalogKey(categoryName),
        description,
        normalizedDescription: normalizeCatalogKey(description),
        priceDivisas: divisasRes.value,
        priceReferencial: null,
        priceReferencialForaneo: null,
        priceStatus: "SIN_PRECIO",
        existingProductId: null,
        priceDiff: null,
        reason: refRes.error,
      });
      continue;
    }

    const hasForaneoColumn = Boolean(raw.hasForaneoColumn);
    let parsedForaneo: string | null = null;
    if (hasForaneoColumn) {
      const foraneoRes = parseExcelPriceCell(raw.rawForaneo, "PVP Ref. Foráneo ($)");
      if (!foraneoRes.ok) {
        summary.errors += 1;
        rows.push({
          rowNumber: raw.rowNumber,
          action: "ERROR",
          categoryName,
          normalizedCategoryName: normalizeCatalogKey(categoryName),
          description,
          normalizedDescription: normalizeCatalogKey(description),
          priceDivisas: divisasRes.value,
          priceReferencial: refRes.value,
          priceReferencialForaneo: null,
          priceStatus: "SIN_PRECIO",
          existingProductId: null,
          priceDiff: null,
          reason: foraneoRes.error,
        });
        continue;
      }
      parsedForaneo = foraneoRes.value;
    }

    const normalizedCategoryName = normalizeCatalogKey(categoryName);
    const normalizedDescription = normalizeCatalogKey(description);
    const compositeKey = buildProductCompositeKey(
      normalizedCategoryName,
      normalizedDescription
    );
    const priceStatus = computePriceStatus(divisasRes.value, refRes.value);

    if (seenKeys.has(compositeKey)) {
      summary.duplicates += 1;
      rows.push({
        rowNumber: raw.rowNumber,
        action: "DUPLICATE",
        categoryName,
        normalizedCategoryName,
        description,
        normalizedDescription,
        priceDivisas: divisasRes.value,
        priceReferencial: refRes.value,
        priceReferencialForaneo: parsedForaneo,
        priceStatus,
        existingProductId: null,
        priceDiff: null,
        reason: "Producto duplicado dentro del archivo.",
      });
      continue;
    }

    seenKeys.add(compositeKey);
    const existing = existingMap.get(compositeKey);

    if (!existing) {
      summary.toCreate += 1;
      if (priceStatus === "COMPLETO") summary.createCompleto += 1;
      else if (priceStatus === "INCOMPLETO") summary.createIncompleto += 1;
      else summary.createSinPrecio += 1;

      rows.push({
        rowNumber: raw.rowNumber,
        action: "CREATE",
        categoryName,
        normalizedCategoryName,
        description,
        normalizedDescription,
        priceDivisas: divisasRes.value,
        priceReferencial: refRes.value,
        priceReferencialForaneo: parsedForaneo,
        priceStatus,
        existingProductId: null,
        priceDiff: null,
        reason: null,
      });
      continue;
    }

    const existingForaneo = existing.priceReferencialForaneo ?? null;
    const effectiveForaneo = hasForaneoColumn ? parsedForaneo : existingForaneo;

    const priceDiff = compareProductPrices({
      previousDivisas: existing.priceDivisas,
      nextDivisas: divisasRes.value,
      previousReferencial: existing.priceReferencial,
      nextReferencial: refRes.value,
      previousForaneo: existingForaneo,
      nextForaneo: hasForaneoColumn ? parsedForaneo : undefined,
    });

    if (priceDiff.anyChanged) {
      summary.toUpdate += 1;
      rows.push({
        rowNumber: raw.rowNumber,
        action: "UPDATE",
        categoryName,
        normalizedCategoryName,
        description,
        normalizedDescription,
        priceDivisas: divisasRes.value,
        priceReferencial: refRes.value,
        priceReferencialForaneo: effectiveForaneo,
        priceStatus,
        existingProductId: existing.id,
        priceDiff,
        reason: null,
      });
    } else {
      summary.unchanged += 1;
      rows.push({
        rowNumber: raw.rowNumber,
        action: "UNCHANGED",
        categoryName,
        normalizedCategoryName,
        description,
        normalizedDescription,
        priceDivisas: divisasRes.value,
        priceReferencial: refRes.value,
        priceReferencialForaneo: effectiveForaneo,
        priceStatus,
        existingProductId: existing.id,
        priceDiff: null,
        reason: null,
      });
    }
  }

  return { summary, rows };
}

const ALLOWED_PREVIEW_ACTIONS = new Set<string>([
  "ALL",
  "CREATE",
  "UPDATE",
  "UNCHANGED",
  "DUPLICATE",
  "ERROR",
]);

export type ImportPreviewFilter = "ALL" | ImportRowAction;

// Filtra y pagina en servidor las filas del plan de importación (5.6 / 3.7)
export function paginateImportPlanRows(
  plan: ImportPlanResult,
  options: { page?: number; pageSize?: number; action?: string } = {}
): {
  action: ImportPreviewFilter;
  result: PaginatedResult<PlannedImportRow>;
} {
  const action = (
    options.action && ALLOWED_PREVIEW_ACTIONS.has(options.action)
      ? options.action
      : "ALL"
  ) as ImportPreviewFilter;

  const filtered =
    action === "ALL"
      ? plan.rows
      : plan.rows.filter((row) => row.action === action);

  const safePageSize = Math.min(Math.max(1, options.pageSize ?? 20), 100);
  const total = filtered.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / safePageSize);
  const requestedPage = Math.max(1, options.page ?? 1);
  const safePage =
    totalPages === 0 ? 1 : Math.min(requestedPage, totalPages);
  const start = (safePage - 1) * safePageSize;

  return {
    action,
    result: buildPaginatedResult({
      items: filtered.slice(start, start + safePageSize),
      total,
      page: safePage,
      pageSize: safePageSize,
    }),
  };
}
