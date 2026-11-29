import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  checkBcvVariation,
  MAX_BCV_VARIATION_RATIO,
} from "../src/lib/bcv/validation.ts";

describe("2.4 Validación de variación BCV (35% R18)", () => {
  it("usa 35% como umbral máximo de variación", () => {
    assert.equal(MAX_BCV_VARIATION_RATIO, 0.35);
  });

  it("permite variaciones dentro del 35% inclusive", () => {
    const okUp = checkBcvVariation("135.00", "100.00");
    assert.equal(okUp.exceedsThreshold, false);
    assert.equal(okUp.variationPercent, 35);

    const okDown = checkBcvVariation("65.00", "100.00");
    assert.equal(okDown.exceedsThreshold, false);
    assert.equal(okDown.variationPercent, 35);
  });

  it("rechaza variaciones superiores al 35% al alza o a la baja", () => {
    const high = checkBcvVariation("135.01", "100.00");
    assert.equal(high.exceedsThreshold, true);
    assert.equal(high.variationPercent, 35.01);

    const low = checkBcvVariation("64.99", "100.00");
    assert.equal(low.exceedsThreshold, true);
    assert.equal(low.variationPercent, 35.01);
  });

  it("permite el primer registro cuando no existe tasa previa", () => {
    const first = checkBcvVariation("926.3592", null);
    assert.equal(first.exceedsThreshold, false);
    assert.equal(first.previousValue, null);
  });
});
