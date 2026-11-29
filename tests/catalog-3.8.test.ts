import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getAuditActionLabel } from "../src/lib/audit/labels.ts";
import type { RawExcelProductRow } from "../src/lib/catalog/excel-reader.ts";
import { planProductImport } from "../src/lib/catalog/import-planner.ts";
import { buildImportReport } from "../src/lib/catalog/import-report.ts";

describe("3.8 Importación: aplicación y reporte final", () => {
  it("genera el reporte exacto de creados, actualizados, omitidos y errores", () => {
    const rows: RawExcelProductRow[] = [
      { rowNumber: 2, rawCategory: "BIOTECNICA", rawDescription: "Acido Urico", rawDivisas: "17,28", rawReferencial: "21,77" },
      { rowNumber: 3, rawCategory: "LABCARE", rawDescription: "Colesterol", rawDivisas: null, rawReferencial: null },
      { rowNumber: 4, rawCategory: "LABCARE", rawDescription: "Trigliceridos", rawDivisas: "8,00", rawReferencial: null },
      { rowNumber: 5, rawCategory: "EQUIPOS", rawDescription: "Microscopio", rawDivisas: "300,00", rawReferencial: "380,00" },
      { rowNumber: 6, rawCategory: "EQUIPOS", rawDescription: "Microscopio", rawDivisas: "300,00", rawReferencial: "380,00" },
      { rowNumber: 7, rawCategory: "PIPETAS", rawDescription: "Pipeta", rawDivisas: "abc", rawReferencial: "6,00" },
    ];

    const plan = planProductImport(rows, []);
    const report = buildImportReport({
      fileName: "prueba.xlsx",
      sheetName: "Hoja 1",
      plan,
      categoriesCreated: 4,
    });

    assert.equal(report.created, 4);
    assert.equal(report.updated, 0);
    assert.equal(report.duplicates, 1);
    assert.equal(report.omitted, 1);
    assert.equal(report.errors, 1);
    assert.equal(report.issues.length, 2);
    assert.equal(report.issues[0].type, "DUPLICATE");
    assert.equal(report.issues[0].rowNumber, 6);
    assert.equal(report.issues[1].type, "ERROR");
    assert.equal(report.issues[1].rowNumber, 7);
    assert.equal(getAuditActionLabel("PRODUCT_IMPORT_APPLIED"), "Importación de catálogo");
  });
});
