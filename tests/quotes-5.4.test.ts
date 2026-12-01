import test from "node:test";
import assert from "node:assert/strict";
import {
  canAddProductToQuote,
  MAX_LINE_QUANTITY,
  MIN_LINE_QUANTITY,
  validateLineQuantity,
} from "../src/lib/quotes/validation.ts";

test("5.4 Bloqueo estricto de productos sin precio completo (R1 / S1)", () => {
  const valid = canAddProductToQuote({
    id: "p1",
    description: "Ácido Úrico Directo 2x100ml",
    priceDivisas: "17.28",
    priceReferencial: "21.77",
    priceStatus: "COMPLETO",
    isActive: true,
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.priceDivisasCents, 1728n);
    assert.equal(valid.priceRefCents, 2177n);
  }

  const sinPrecio = canAddProductToQuote({
    id: "p2",
    description: "Reactivo sin precio",
    priceDivisas: null,
    priceReferencial: null,
    priceStatus: "SIN_PRECIO",
    isActive: true,
  });
  assert.equal(sinPrecio.ok, false);

  const incompleto = canAddProductToQuote({
    id: "p3",
    description: "Reactivo un solo precio",
    priceDivisas: "10.00",
    priceReferencial: null,
    priceStatus: "INCOMPLETO",
    isActive: true,
  });
  assert.equal(incompleto.ok, false);

  const inactivo = canAddProductToQuote({
    id: "p4",
    description: "Reactivo inactivo",
    priceDivisas: "10.00",
    priceReferencial: "12.00",
    priceStatus: "COMPLETO",
    isActive: false,
  });
  assert.equal(inactivo.ok, false);

  const precioCero = canAddProductToQuote({
    id: "p5",
    description: "Reactivo en cero",
    priceDivisas: "0.00",
    priceReferencial: "12.00",
    priceStatus: "COMPLETO",
    isActive: true,
  });
  assert.equal(precioCero.ok, false);
});

test("5.4 Validación de cantidades R18 (enteros de 1 a 99.999)", () => {
  assert.deepEqual(validateLineQuantity(MIN_LINE_QUANTITY), { ok: true, quantity: 1 });
  assert.deepEqual(validateLineQuantity(MAX_LINE_QUANTITY), { ok: true, quantity: 99_999 });
  assert.deepEqual(validateLineQuantity("15"), { ok: true, quantity: 15 });

  assert.equal(validateLineQuantity(0).ok, false);
  assert.equal(validateLineQuantity(-2).ok, false);
  assert.equal(validateLineQuantity(1.5).ok, false);
  assert.equal(validateLineQuantity(100_000).ok, false);
  assert.equal(validateLineQuantity("").ok, false);
});
