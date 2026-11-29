import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { readClientsExcelBuffer } from "../src/lib/clients/excel-reader.ts";
import { planClientsImport } from "../src/lib/clients/import-planner.ts";

describe("4.6 Importación de clientes desde Excel real", () => {
  it("lee Directorio_Clientes.xlsx y clasifica válidos, duplicados y errores", async () => {
    const filePath = path.resolve(process.cwd(), "docs/Directorio_Clientes.xlsx");
    const buffer = fs.readFileSync(filePath);

    const parsed = await readClientsExcelBuffer(
      buffer,
      "Directorio_Clientes.xlsx"
    );
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    assert.equal(parsed.data.sheetName, "Clientes");
    assert.equal(parsed.data.totalDataRows, 30);

    const existing = new Map<string, { name: string; rif: string }>([
      ["J405251638", { name: "Anhelab C.A", rif: "J-40525163-8" }],
    ]);

    const plan = planClientsImport(parsed.data.rows, existing);
    assert.equal(plan.summary.total, 30);
    assert.equal(plan.summary.duplicate, 1);
    assert.ok(plan.summary.error >= 2);
    assert.equal(
      plan.summary.create + plan.summary.duplicate + plan.summary.error,
      30
    );

    const aribrasca = plan.rows.find((r) => r.name.includes("Aribrasca"));
    assert.equal(aribrasca?.action, "ERROR");

    const somayi = plan.rows.find((r) => r.name.includes("Somayi"));
    assert.equal(somayi?.action, "ERROR");
  });

  it("detecta duplicados dentro del mismo archivo aunque varíen los guiones", () => {
    const existing = new Map<string, { name: string; rif: string }>();
    const plan = planClientsImport(
      [
        {
          rowNumber: 5,
          rawName: "Clínica Uga C.A",
          rawRif: "J-30959411-7",
          rawAddress: null,
          rawPhone: null,
        },
        {
          rowNumber: 6,
          rawName: "Clínica Uga Duplicada",
          rawRif: "J30959411-7",
          rawAddress: null,
          rawPhone: "0414-1234567",
        },
      ],
      existing
    );

    assert.equal(plan.summary.create, 1);
    assert.equal(plan.summary.duplicate, 1);
    assert.equal(plan.summary.error, 0);
  });
});
