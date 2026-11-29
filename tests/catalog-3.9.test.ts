import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { RawExcelProductRow } from "../src/lib/catalog/excel-reader.ts";
import {
  planProductImport,
  type ExistingProductSnapshot,
} from "../src/lib/catalog/import-planner.ts";
import { buildPriceAuditDetail } from "../src/lib/catalog/price-diff.ts";

describe("3.9 Actualización masiva repetible e idempotencia", () => {
  const INITIAL_ROWS: RawExcelProductRow[] = [
    { rowNumber: 2, rawCategory: "BIOTECNICA", rawDescription: "Acido Urico Directo 2x100ml", rawDivisas: "17,28", rawReferencial: "21,77" },
    { rowNumber: 3, rawCategory: "WIENER LAB", rawDescription: "Glucosa Enzimatica 1x500ml", rawDivisas: "10,00", rawReferencial: "12,50" },
    { rowNumber: 4, rawCategory: "LABCARE", rawDescription: "Colesterol Total 2x100ml", rawDivisas: null, rawReferencial: null },
    { rowNumber: 5, rawCategory: "LABCARE", rawDescription: "Trigliceridos 2x100ml", rawDivisas: "8,00", rawReferencial: null },
    { rowNumber: 6, rawCategory: "LIQUIDOS", rawDescription: "Alcohol Isopropilico 1L", rawDivisas: null, rawReferencial: "5,00" },
    { rowNumber: 7, rawCategory: "EQUIPOS", rawDescription: "Microscopio Binocular", rawDivisas: "300,00", rawReferencial: "380,00" },
    { rowNumber: 8, rawCategory: "EQUIPOS", rawDescription: "Microscopio Binocular", rawDivisas: "300,00", rawReferencial: "380,00" },
    { rowNumber: 9, rawCategory: "PIPETAS", rawDescription: "Pipeta 10ul", rawDivisas: "4,50", rawReferencial: "6,00" },
    { rowNumber: 10, rawCategory: "PIPETAS", rawDescription: "Pipeta 100ul", rawDivisas: "abc", rawReferencial: "6,00" },
    { rowNumber: 11, rawCategory: "DESCARTABLE", rawDescription: "", rawDivisas: "1,00", rawReferencial: "1,50" },
  ];

  it("reimportar el mismo archivo es 100% idempotente (no duplica nada, 0 creados, 0 actualizados)", () => {
    // 1. Simular primera importación
    const initialPlan = planProductImport(INITIAL_ROWS, []);
    assert.equal(initialPlan.summary.toCreate, 7);

    // Snapshot resultante en BD tras la primera importación
    const databaseSnapshot: ExistingProductSnapshot[] = initialPlan.rows
      .filter((r) => r.action === "CREATE")
      .map((r, i) => ({
        id: `prod_${i + 1}`,
        categoryName: r.categoryName,
        normalizedCategoryName: r.normalizedCategoryName,
        description: r.description,
        normalizedDescription: r.normalizedDescription,
        priceDivisas: r.priceDivisas,
        priceReferencial: r.priceReferencial,
      }));

    // 2. Reimportar exactamente el mismo archivo
    const reimportPlan = planProductImport(INITIAL_ROWS, databaseSnapshot);

    assert.equal(reimportPlan.summary.toCreate, 0);
    assert.equal(reimportPlan.summary.toUpdate, 0);
    assert.equal(reimportPlan.summary.unchanged, 7);
    assert.equal(reimportPlan.summary.duplicates, 1);
    assert.equal(reimportPlan.summary.errors, 2);

    // Ninguna fila genera diffs de precio al ser idéntica
    const updateRows = reimportPlan.rows.filter((r) => r.action === "UPDATE");
    assert.equal(updateRows.length, 0);
  });

  it("actualiza únicamente los productos cuyos precios cambiaron y audita el cambio (Anexo A.1)", () => {
    // 1. Snapshot inicial
    const initialPlan = planProductImport(INITIAL_ROWS, []);
    const databaseSnapshot: ExistingProductSnapshot[] = initialPlan.rows
      .filter((r) => r.action === "CREATE")
      .map((r, i) => ({
        id: `prod_${i + 1}`,
        categoryName: r.categoryName,
        normalizedCategoryName: r.normalizedCategoryName,
        description: r.description,
        normalizedDescription: r.normalizedDescription,
        priceDivisas: r.priceDivisas,
        priceReferencial: r.priceReferencial,
      }));

    // 2. Archivo v2: fila 3 (Glucosa) pasa a 11,00 / 13,75 y se agrega Hemoglobina
    const v2Rows: RawExcelProductRow[] = [
      ...INITIAL_ROWS.map((r) =>
        r.rowNumber === 3
          ? { ...r, rawDivisas: "11,00", rawReferencial: "13,75" }
          : r
      ),
      {
        rowNumber: 12,
        rawCategory: "WIENER LAB",
        rawDescription: "Hemoglobina 1x100ml",
        rawDivisas: "15,00",
        rawReferencial: "18,00",
      },
    ];

    const v2Plan = planProductImport(v2Rows, databaseSnapshot);

    assert.equal(v2Plan.summary.toCreate, 1);
    assert.equal(v2Plan.summary.toUpdate, 1);
    assert.equal(v2Plan.summary.unchanged, 6);
    assert.equal(v2Plan.summary.duplicates, 1);
    assert.equal(v2Plan.summary.errors, 2);

    // Verificar que solo la fila con cambio de precio genera diff y auditoría
    const updated = v2Plan.rows.find((r) => r.action === "UPDATE");
    assert.ok(updated);
    assert.equal(updated.description, "Glucosa Enzimatica 1x500ml");
    assert.ok(updated.priceDiff);
    assert.equal(updated.priceDiff.previousDivisas, "10.00");
    assert.equal(updated.priceDiff.nextDivisas, "11.00");
    assert.equal(updated.priceDiff.previousReferencial, "12.50");
    assert.equal(updated.priceDiff.nextReferencial, "13.75");

    const auditDetail = buildPriceAuditDetail(updated.description, updated.priceDiff);
    assert.ok(auditDetail.includes("Divisas $10,00 → $11,00"));
    assert.ok(auditDetail.includes("Referencial $12,50 → $13,75"));
  });

  it("evita duplicación ante variaciones de espacios en blanco o mayúsculas/minúsculas", () => {
    const existing: ExistingProductSnapshot[] = [
      {
        id: "prod_1",
        categoryName: "BIOTECNICA",
        normalizedCategoryName: "biotecnica",
        description: "Acido Urico Directo 2x100ml",
        normalizedDescription: "acido urico directo 2x100ml",
        priceDivisas: "17.28",
        priceReferencial: "21.77",
      },
    ];

    // Fila entrante con espacios múltiples y minúsculas
    const incomingRows: RawExcelProductRow[] = [
      {
        rowNumber: 2,
        rawCategory: "  biotecnica  ",
        rawDescription: "  Acido   Urico  Directo   2x100ml  ",
        rawDivisas: "17.28",
        rawReferencial: "21.77",
      },
    ];

    const plan = planProductImport(incomingRows, existing);
    assert.equal(plan.summary.toCreate, 0);
    assert.equal(plan.summary.toUpdate, 0);
    assert.equal(plan.summary.unchanged, 1);
  });
});
