import test from "node:test";
import assert from "node:assert/strict";
import { calculateQuoteTotals } from "../src/lib/quotes/totals.ts";

test("5.5 Totales dobles al centavo con caso de referencia R15", () => {
  const result = calculateQuoteTotals(
    [
      { productId: "l1", quantity: 1, priceReferencial: "40.00", priceDivisas: "30.00" },
      { productId: "l2", quantity: 1, priceReferencial: "35.00", priceDivisas: "28.00" },
      { productId: "l3", quantity: 1, priceReferencial: "25.00", priceDivisas: "20.00" },
    ],
    "40.00"
  );

  assert.equal(result.totalRefCents, 10000n); // $100,00
  assert.equal(result.totalDivisasCents, 7800n); // $78,00
  assert.equal(result.totalBsCents, 400000n); // 4.000,00 Bs
});

test("5.5 Redondeo R16 / Anexo A.4.2 con tasa BCV sin redondear", () => {
  const result = calculateQuoteTotals(
    [
      { productId: "p1", quantity: 1, priceReferencial: "30.10", priceDivisas: "26.00" },
    ],
    "38.4567"
  );

  assert.equal(result.totalRefCents, 3010n);
  assert.equal(result.totalDivisasCents, 2600n);
  // 30,10 * 38,4567 = 1157,54667 -> 1157,55 Bs
  assert.equal(result.totalBsCents, 115755n);
});

test("5.5 Suma única sobre total referencial y tasa de 8 decimales", () => {
  const result = calculateQuoteTotals(
    [
      { productId: "p1", quantity: 3, priceReferencial: "11.15", priceDivisas: "9.50" },
      { productId: "p2", quantity: 2, priceReferencial: "5.25", priceDivisas: "4.20" },
    ],
    "45.12345678"
  );

  // Líneas: (3*11.15=33.45) + (2*5.25=10.50) = 43.95 ref; (3*9.50=28.50) + (2*4.20=8.40) = 36.90 div
  assert.equal(result.totalRefCents, 4395n);
  assert.equal(result.totalDivisasCents, 3690n);
  // 43.95 * 45.12345678 = 1983.175925481 -> 1983.18 Bs
  assert.equal(result.totalBsCents, 198318n);
});
