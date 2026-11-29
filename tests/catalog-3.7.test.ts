import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { readProductsExcelBuffer, type RawExcelProductRow } from "../src/lib/catalog/excel-reader.ts";
import {
  paginateImportPlanRows,
  planProductImport,
  type ExistingProductSnapshot,
} from "../src/lib/catalog/import-planner.ts";

const ANEXO_A1_ROWS: RawExcelProductRow[] = [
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

describe("3.7 Importación: vista previa y Anexo A.1", () => {
  it("clasifica la primera importación del Anexo A.1 exactamente como se espera", () => {
    const plan = planProductImport(ANEXO_A1_ROWS, []);
    assert.equal(plan.summary.toCreate, 7);
    assert.equal(plan.summary.createCompleto, 4);
    assert.equal(plan.summary.createSinPrecio, 1);
    assert.equal(plan.summary.createIncompleto, 2);
    assert.equal(plan.summary.duplicates, 1);
    assert.equal(plan.summary.errors, 2);
    assert.equal(plan.summary.toUpdate, 0);
    assert.equal(plan.summary.unchanged, 0);

    const dupRow = plan.rows.find((r) => r.rowNumber === 8);
    assert.equal(dupRow?.action, "DUPLICATE");

    const errNum = plan.rows.find((r) => r.rowNumber === 10);
    assert.equal(errNum?.action, "ERROR");

    const errDesc = plan.rows.find((r) => r.rowNumber === 11);
    assert.equal(errDesc?.action, "ERROR");
  });

  it("detecta 0 creados, 0 actualizados y 7 sin cambios al reimportar (Anexo A.1)", () => {
    const first = planProductImport(ANEXO_A1_ROWS, []);
    const existing: ExistingProductSnapshot[] = first.rows
      .filter((r) => r.action === "CREATE")
      .map((r, idx) => ({
        id: `prod_${idx + 1}`,
        categoryName: r.categoryName,
        normalizedCategoryName: r.normalizedCategoryName,
        description: r.description,
        normalizedDescription: r.normalizedDescription,
        priceDivisas: r.priceDivisas,
        priceReferencial: r.priceReferencial,
      }));

    const second = planProductImport(ANEXO_A1_ROWS, existing);
    assert.equal(second.summary.toCreate, 0);
    assert.equal(second.summary.toUpdate, 0);
    assert.equal(second.summary.unchanged, 7);
    assert.equal(second.summary.duplicates, 1);
    assert.equal(second.summary.errors, 2);
  });

  it("detecta cambios de precio y producto nuevo en segunda versión (Anexo A.1)", () => {
    const first = planProductImport(ANEXO_A1_ROWS, []);
    const existing: ExistingProductSnapshot[] = first.rows
      .filter((r) => r.action === "CREATE")
      .map((r, idx) => ({
        id: `prod_${idx + 1}`,
        categoryName: r.categoryName,
        normalizedCategoryName: r.normalizedCategoryName,
        description: r.description,
        normalizedDescription: r.normalizedDescription,
        priceDivisas: r.priceDivisas,
        priceReferencial: r.priceReferencial,
      }));

    const v2Rows: RawExcelProductRow[] = [
      ...ANEXO_A1_ROWS.map((r) =>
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

    const v2 = planProductImport(v2Rows, existing);
    assert.equal(v2.summary.toUpdate, 1);
    assert.equal(v2.summary.toCreate, 1);
    assert.equal(v2.summary.unchanged, 6);
    assert.equal(v2.summary.duplicates, 1);
    assert.equal(v2.summary.errors, 2);

    const updatedRow = v2.rows.find((r) => r.action === "UPDATE");
    assert.equal(updatedRow?.priceDiff?.previousDivisas, "10.00");
    assert.equal(updatedRow?.priceDiff?.nextDivisas, "11.00");
    assert.equal(updatedRow?.priceDiff?.previousReferencial, "12.50");
    assert.equal(updatedRow?.priceDiff?.nextReferencial, "13.75");
  });

  it("analiza el Excel real Lista_de_Precios_Agosto_2026.xlsx sin errores de fila", async () => {
    const filePath = path.join(
      process.cwd(),
      "docs",
      "Lista_de_Precios_Agosto_2026.xlsx"
    );
    const buffer = await readFile(filePath);
    const readRes = await readProductsExcelBuffer(buffer, "Lista_de_Precios_Agosto_2026.xlsx");
    assert.equal(readRes.ok, true);
    if (!readRes.ok) return;

    const plan = planProductImport(readRes.data.rows, []);
    assert.equal(plan.summary.totalRows, 801);
    assert.equal(plan.summary.errors, 0);
    assert.ok(plan.summary.toCreate > 790);
    assert.ok(plan.summary.createSinPrecio >= 90);
  });

  it("filtra y pagina las filas de la vista previa en servidor respetando límite máximo", () => {
    const plan = planProductImport(ANEXO_A1_ROWS, []);
    const page1 = paginateImportPlanRows(plan, { page: 1, pageSize: 4, action: "ALL" });
    assert.equal(page1.action, "ALL");
    assert.equal(page1.result.items.length, 4);
    assert.equal(page1.result.pagination.total, 10);
    assert.equal(page1.result.pagination.totalPages, 3);
    assert.equal(page1.result.pagination.hasNextPage, true);

    const errorsOnly = paginateImportPlanRows(plan, { page: 99, pageSize: 500, action: "ERROR" });
    assert.equal(errorsOnly.action, "ERROR");
    assert.equal(errorsOnly.result.items.length, 2);
    assert.equal(errorsOnly.result.pagination.page, 1);
    assert.equal(errorsOnly.result.pagination.pageSize, 100);
  });
});
