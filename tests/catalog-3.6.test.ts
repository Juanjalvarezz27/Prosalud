import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { hasPermission } from "../src/lib/auth/permissions.ts";
import {
  MAX_EXCEL_FILE_BYTES,
  readProductsExcelBuffer,
  validateExcelFileMeta,
} from "../src/lib/catalog/excel-reader.ts";

describe("3.6 Importación: carga y lectura del Excel (R18)", () => {
  it("lee completo el Excel real Lista_de_Precios_Agosto_2026.xlsx (801 filas)", async () => {
    const filePath = path.join(
      process.cwd(),
      "docs",
      "Lista_de_Precios_Agosto_2026.xlsx"
    );
    const buffer = await readFile(filePath);
    const result = await readProductsExcelBuffer(
      buffer,
      "Lista_de_Precios_Agosto_2026.xlsx"
    );

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data.sheetName, "Lista de Precios");
      assert.equal(result.data.totalDataRows, 801);
      assert.equal(result.data.rows[0].rowNumber, 5);
      assert.equal(result.data.rows[0].rawCategory, "BIOGAMMA");
    }
  });

  it("rechaza archivos mayores a 5 MB, vacíos, con extensión inválida o corruptos (R18)", async () => {
    const overLimit = validateExcelFileMeta({
      name: "lista.xlsx",
      size: MAX_EXCEL_FILE_BYTES + 1,
    });
    assert.equal(overLimit.ok, false);

    const badExt = validateExcelFileMeta({
      name: "lista.csv",
      size: 1024,
    });
    assert.equal(badExt.ok, false);

    const empty = validateExcelFileMeta({ name: "lista.xlsx", size: 0 });
    assert.equal(empty.ok, false);

    const corrupt = await readProductsExcelBuffer(
      Buffer.from("no-es-un-xlsx-valido"),
      "corrupto.xlsx"
    );
    assert.equal(corrupt.ok, false);
  });

  it("restringe products:import exclusivamente al rol ADMIN (R12)", () => {
    assert.equal(hasPermission("ADMIN", "products:import"), true);
    assert.equal(hasPermission("TRABAJADOR", "products:import"), false);
  });
});
