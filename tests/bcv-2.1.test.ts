import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getTargetBcvEffectiveDate } from "../src/lib/bcv/dates.ts";

describe("2.1 Tasa BCV - fecha valor R17 / Anexo A.3", () => {
  it("usa el mismo día calendario de Caracas de lunes a viernes", () => {
    // Viernes 27/11/2026 23:30 Caracas (03:30 UTC del 28/11)
    assert.equal(getTargetBcvEffectiveDate("2026-11-28T03:30:00.000Z"), "2026-11-27");
    // Lunes 30/11/2026 10:00 Caracas
    assert.equal(getTargetBcvEffectiveDate("2026-11-30T14:00:00.000Z"), "2026-11-30");
  });

  it("usa el lunes siguiente para sábado y domingo (Anexo A.3)", () => {
    // Sábado 28/11/2026 15:00 Caracas
    assert.equal(getTargetBcvEffectiveDate("2026-11-28T19:00:00.000Z"), "2026-11-30");
    // Domingo 29/11/2026 23:00 Caracas (03:00 UTC del 30/11)
    assert.equal(getTargetBcvEffectiveDate("2026-11-30T03:00:00.000Z"), "2026-11-30");
  });
});
