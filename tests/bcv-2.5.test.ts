import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hasPermission } from "../src/lib/auth/permissions.ts";
import { validateManualBcvInput } from "../src/lib/bcv/validation.ts";

describe("2.5 Entrada manual de tasa BCV (admin)", () => {
  it("normaliza coma decimal y usa la fecha valor objetivo por defecto", () => {
    // Sábado 28/11/2026 -> fecha valor lunes 2026-11-30
    const res = validateManualBcvInput(
      { value: "930,1254" },
      new Date("2026-11-28T19:00:00.000Z")
    );
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.data.value, "930.1254");
      assert.equal(res.data.effectiveDate, "2026-11-30");
      assert.equal(res.data.confirmLargeVariation, false);
    }
  });

  it("rechaza valores inválidos, cero o con más de 8 decimales (R18)", () => {
    assert.equal(validateManualBcvInput({ value: "0" }).ok, false);
    assert.equal(validateManualBcvInput({ value: "-5" }).ok, false);
    assert.equal(validateManualBcvInput({ value: "100.123456789" }).ok, false);
    assert.equal(
      validateManualBcvInput({ value: "100", effectiveDate: "28-11-2026" }).ok,
      false
    );
  });

  it("restringe bcv:set_manual exclusivamente al rol ADMIN (R12)", () => {
    assert.equal(hasPermission("ADMIN", "bcv:set_manual"), true);
    assert.equal(hasPermission("TRABAJADOR", "bcv:set_manual"), false);
  });
});
