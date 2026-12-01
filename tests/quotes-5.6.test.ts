import test from "node:test";
import assert from "node:assert/strict";
import { calculateQuoteTotals } from "../src/lib/quotes/totals.ts";

test("5.6 Descuento por porcentaje en línea (Anexo A.4.1 / R16)", () => {
  const result = calculateQuoteTotals(
    [
      {
        productId: "p1",
        quantity: 3,
        priceReferencial: "11.15",
        priceDivisas: "9.00",
        discount: { type: "PERCENTAGE", value: "10" },
      },
    ],
    "38.4567"
  );

  // Base ref: 33.45; 10% = 3.345 -> 3.35; total ref = 30.10 (A.4.1)
  assert.equal(result.lines[0].discountRefCents, 335n);
  assert.equal(result.lines[0].totalRefCents, 3010n);
  // Base div: 27.00; 10% = 2.70; total div = 24.30
  assert.equal(result.lines[0].discountDivisasCents, 270n);
  assert.equal(result.lines[0].totalDivisasCents, 2430n);
  // 30.10 * 38.4567 = 1157.55 Bs (A.4.2)
  assert.equal(result.totalBsCents, 115755n);
  assert.equal(result.isValidTotal, true);
});

test("5.6 Descuento por monto en $ ref. trasladado al precio divisas (R9 / S5)", () => {
  // Factor divisas = 30 / 40 = 0.75
  const result = calculateQuoteTotals(
    [
      {
        productId: "p1",
        quantity: 1,
        priceReferencial: "40.00",
        priceDivisas: "30.00",
        discount: { type: "FIXED_AMOUNT", value: "8.00" },
      },
    ],
    "40.00"
  );

  // Descuento ref = $8.00 -> descuento divisas = 8.00 * 0.75 = $6.00
  assert.equal(result.lines[0].discountRefCents, 800n);
  assert.equal(result.lines[0].discountDivisasCents, 600n);
  assert.equal(result.totalRefCents, 3200n);
  assert.equal(result.totalDivisasCents, 2400n);
  assert.equal(result.totalBsCents, 128000n); // 32.00 * 40 = 1280.00 Bs
});

test("5.6 Descuento global a toda la orden y validaciones R18", () => {
  // Caso válido: 10% global sobre $100 ref / $78 div
  const validGlobal = calculateQuoteTotals(
    [
      { productId: "l1", quantity: 1, priceReferencial: "40.00", priceDivisas: "30.00" },
      { productId: "l2", quantity: 1, priceReferencial: "35.00", priceDivisas: "28.00" },
      { productId: "l3", quantity: 1, priceReferencial: "25.00", priceDivisas: "20.00" },
    ],
    "40.00",
    { type: "PERCENTAGE", value: "10" }
  );

  assert.equal(validGlobal.isValidTotal, true);
  assert.equal(validGlobal.globalDiscountRefCents, 1000n); // $10,00
  assert.equal(validGlobal.globalDiscountDivisasCents, 780n); // $7,80
  assert.equal(validGlobal.totalRefCents, 9000n); // $90,00
  assert.equal(validGlobal.totalDivisasCents, 7020n); // $70,20
  assert.equal(validGlobal.totalBsCents, 360000n); // 3.600,00 Bs

  // Permite regalar la cotización completa con un descuento válido del 100% (R18)
  const zeroTotal = calculateQuoteTotals(
    [{ productId: "l1", quantity: 1, priceReferencial: "40.00", priceDivisas: "30.00" }],
    "40.00",
    { type: "PERCENTAGE", value: "100" }
  );
  assert.equal(zeroTotal.isValidTotal, true);
  assert.equal(zeroTotal.totalRefCents, 0n);
  assert.equal(zeroTotal.totalDivisasCents, 0n);
  assert.equal(zeroTotal.totalBsCents, 0n);
  assert.equal(zeroTotal.discountError, undefined);

  const zeroLineTotal = calculateQuoteTotals(
    [
      {
        productId: "l1",
        quantity: 1,
        priceReferencial: "40.00",
        priceDivisas: "30.00",
        discount: { type: "PERCENTAGE", value: "100" },
      },
    ],
    "40.00"
  );
  assert.equal(zeroLineTotal.isValidTotal, true);
  assert.equal(zeroLineTotal.totalRefCents, 0n);
  assert.equal(zeroLineTotal.discountError, undefined);

  // Un total cero sin un subtotal positivo cubierto por descuento sigue siendo inválido.
  const zeroBase = calculateQuoteTotals(
    [{ productId: "l1", quantity: 1, priceReferencial: "0.00", priceDivisas: "0.00" }],
    "40.00"
  );
  assert.equal(zeroBase.isValidTotal, false);
  assert.ok(zeroBase.discountError);

  // Rechaza porcentaje > 100 o monto > base (R18)
  const overMaxPercent = calculateQuoteTotals(
    [{ productId: "l1", quantity: 1, priceReferencial: "40.00", priceDivisas: "30.00" }],
    "40.00",
    { type: "PERCENTAGE", value: "120" }
  );
  assert.equal(overMaxPercent.isValidTotal, false);

  const overBaseAmount = calculateQuoteTotals(
    [{ productId: "l1", quantity: 1, priceReferencial: "40.00", priceDivisas: "30.00" }],
    "40.00",
    { type: "FIXED_AMOUNT", value: "50.00" }
  );
  assert.equal(overBaseAmount.isValidTotal, false);
});
