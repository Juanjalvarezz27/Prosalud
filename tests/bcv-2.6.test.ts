import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildBcvIndicatorData,
  formatBcvIsoDateVe,
  formatBcvValueLabel,
  getBcvSourceLabel,
} from "../src/lib/bcv/labels.ts";

describe("2.6 Indicador global de tasa BCV y aviso de desactualización", () => {
  it("marca sin tasa cuando no hay ningún registro en el sistema", () => {
    // Sábado 28/11/2026 -> fecha valor lunes 30/11/2026
    const indicator = buildBcvIndicatorData(
      null,
      new Date("2026-11-28T19:00:00.000Z")
    );

    assert.equal(indicator.hasRate, false);
    assert.equal(indicator.isOutdated, true);
    assert.equal(indicator.formattedValue, "Sin tasa");
    assert.equal(indicator.targetEffectiveDate, "2026-11-30");
    assert.equal(indicator.formattedTargetDate, "30/11/2026");
  });

  it("construye indicador vigente con valor, fecha y fuente", () => {
    const indicator = buildBcvIndicatorData(
      {
        rate: {
          id: "r1",
          value: "45.1234",
          effectiveDate: "2026-11-30",
          source: "PRIMARY_API",
          createdById: null,
          createdByName: null,
          createdAt: new Date("2026-11-27T21:00:00.000Z"),
        },
        targetEffectiveDate: "2026-11-30",
        isOutdated: false,
      },
      new Date("2026-11-28T19:00:00.000Z")
    );

    assert.equal(indicator.hasRate, true);
    assert.equal(indicator.isOutdated, false);
    assert.equal(indicator.formattedValue, "45,1234 Bs/$");
    assert.equal(indicator.formattedDate, "30/11/2026");
    assert.equal(indicator.sourceLabel, "BCV (Principal)");
  });

  it("marca desactualizada cuando solo hay una tasa anterior (fallback operativo R17)", () => {
    const indicator = buildBcvIndicatorData({
      rate: {
        id: "r0",
        value: "44.5",
        effectiveDate: "2026-11-27",
        source: "FALLBACK_API",
        createdById: null,
        createdByName: null,
        createdAt: new Date("2026-11-27T14:00:00.000Z"),
      },
      targetEffectiveDate: "2026-11-30",
      isOutdated: true,
    });

    assert.equal(indicator.hasRate, true);
    assert.equal(indicator.isOutdated, true);
    assert.equal(indicator.formattedValue, "44,50 Bs/$");
    assert.equal(indicator.formattedDate, "27/11/2026");
    assert.equal(indicator.formattedTargetDate, "30/11/2026");
    assert.equal(indicator.sourceLabel, "Respaldo");
  });

  it("formatea etiquetas de fuente, fecha ISO y valores decimales", () => {
    assert.equal(getBcvSourceLabel("MANUAL"), "Manual");
    assert.equal(formatBcvIsoDateVe("2026-12-01"), "01/12/2026");
    assert.equal(formatBcvValueLabel("1234.5678"), "1.234,5678 Bs/$");
  });
});
