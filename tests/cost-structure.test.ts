import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyMarkupCents,
  calculatePricesFromCost,
  validateCostStructureInput,
} from "../src/lib/catalog/cost-structure.ts";

describe("Estructura de costos - Cálculo BigInt y validaciones", () => {
  it("calcula markup clásico exacto en BigInt con redondeo half-up", () => {
    // $10,00 + 30% = $13,00
    assert.equal(applyMarkupCents(1000n, 3000n), 1300n);
    // $13,00 + 26% = $16,38
    assert.equal(applyMarkupCents(1300n, 2600n), 1638n);
    // $17,28 + 26% = $21,7728 -> $21,77
    assert.equal(applyMarkupCents(1728n, 2600n), 2177n);
    // $10,00 + 0% = $10,00
    assert.equal(applyMarkupCents(1000n, 0n), 1000n);
  });

  it("deriva PVP Divisas, Referencial y Foráneo directamente desde el costo base", () => {
    const completo = calculatePricesFromCost({
      costUsd: "10.00",
      marginDivisasPct: "30.00",
      refGapPct: "40.00",
      foraneoGapPct: "50.00",
    });

    assert.equal(completo.priceDivisas, "13.00");
    assert.equal(completo.priceReferencial, "14.00");
    assert.equal(completo.priceReferencialForaneo, "15.00");

    const sinForaneo = calculatePricesFromCost({
      costUsd: "10.00",
      marginDivisasPct: "30.00",
      refGapPct: "40.00",
      foraneoGapPct: null,
    });

    assert.equal(sinForaneo.priceDivisas, "13.00");
    assert.equal(sinForaneo.priceReferencial, "14.00");
    assert.equal(sinForaneo.priceReferencialForaneo, null);

    const soloRef = calculatePricesFromCost({
      costUsd: "10.00",
      marginDivisasPct: null,
      refGapPct: "40.00",
      foraneoGapPct: null,
    });
    assert.equal(soloRef.priceDivisas, null);
    assert.equal(soloRef.priceReferencial, "14.00");

    const sinCosto = calculatePricesFromCost({
      costUsd: null,
      marginDivisasPct: "30.00",
      refGapPct: "40.00",
      foraneoGapPct: null,
    });
    assert.equal(sinCosto.priceDivisas, null);
    assert.equal(sinCosto.priceReferencial, null);
  });

  it("valida formato venezolano (coma, $ y %) y rechaza negativos o excesivos", () => {
    const ok = validateCostStructureInput({
      costUsd: "$12,50",
      marginDivisasPct: "35,5%",
      refGapPct: "26",
      foraneoGapPct: "",
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.data.costUsd, "12.50");
      assert.equal(ok.data.marginDivisasPct, "35.50");
      assert.equal(ok.data.refGapPct, "26.00");
      assert.equal(ok.data.foraneoGapPct, null);
    }

    const costoCero = validateCostStructureInput({ costUsd: "0" });
    assert.equal(costoCero.ok, false);

    const margenNegativo = validateCostStructureInput({
      costUsd: "10",
      marginDivisasPct: "-5",
    });
    assert.equal(margenNegativo.ok, false);

    const margenExcesivo = validateCostStructureInput({
      costUsd: "10",
      marginDivisasPct: "1200",
    });
    assert.equal(margenExcesivo.ok, false);
  });
});
