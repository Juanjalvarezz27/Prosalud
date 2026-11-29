import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeProductPriceSummary } from "../src/lib/catalog/pricing.ts";

describe("3.3 Detalle de producto - equivalente en Bs al centavo", () => {
  it("calcula el equivalente en Bs con precisión HALF_UP usando la tasa vigente (Anexo A.4)", () => {
    const res = computeProductPriceSummary({
      priceDivisas: "24.00",
      priceReferencial: "30.10",
      bcvRateValue: "38.4567",
    });

    assert.equal(res.divisasFormatted, "$24,00");
    assert.equal(res.referencialFormatted, "$30,10");
    assert.equal(res.referencialBsCents, "115755");
    assert.equal(res.referencialBsFormatted, "1.157,55 Bs.");
  });

  it("omite equivalente en Bs cuando falta el precio referencial o la tasa", () => {
    const sinReferencial = computeProductPriceSummary({
      priceDivisas: "8.00",
      priceReferencial: null,
      bcvRateValue: "40.00",
    });
    assert.equal(sinReferencial.divisasFormatted, "$8,00");
    assert.equal(sinReferencial.referencialFormatted, null);
    assert.equal(sinReferencial.referencialBsFormatted, null);

    const sinTasa = computeProductPriceSummary({
      priceDivisas: "10.00",
      priceReferencial: "12.50",
      bcvRateValue: null,
    });
    assert.equal(sinTasa.divisasFormatted, "$10,00");
    assert.equal(sinTasa.referencialFormatted, "$12,50");
    assert.equal(sinTasa.referencialBsFormatted, null);
  });
});
