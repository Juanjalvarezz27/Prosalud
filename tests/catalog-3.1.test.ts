import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanCatalogText, computePriceStatus, normalizeCatalogKey } from "../src/lib/catalog/normalize.ts";
import { validateCategoryInput, validateProductInput } from "../src/lib/catalog/validation.ts";

describe("3.1 Modelo de categorías y productos", () => {
  it("normaliza claves de categoría y descripción sin tildes ni espacios redundantes", () => {
    assert.equal(cleanCatalogText("  Ácido   Úrico  2x100ml "), "Ácido Úrico 2x100ml");
    assert.equal(normalizeCatalogKey("  Ácido   Úrico  2x100ml "), "acido urico 2x100ml");
    assert.equal(normalizeCatalogKey("BIOTECNICA"), normalizeCatalogKey("Biotécnica"));
  });

  it("calcula el estado de precio correcto según ambos precios (S1)", () => {
    assert.equal(computePriceStatus("17.28", "21.77"), "COMPLETO");
    assert.equal(computePriceStatus("8.00", null), "INCOMPLETO");
    assert.equal(computePriceStatus(null, "5.00"), "INCOMPLETO");
    assert.equal(computePriceStatus(null, null), "SIN_PRECIO");
    assert.equal(computePriceStatus("", "  "), "SIN_PRECIO");
  });

  it("valida productos completos, incompletos y sin precio aceptando coma decimal", () => {
    const completo = validateProductInput({
      description: "Acido Urico Directo 2x100ml",
      priceDivisas: "17,28",
      priceReferencial: "$ 21,77",
    });
    assert.equal(completo.ok, true);
    if (completo.ok) {
      assert.equal(completo.data.priceDivisas, "17.28");
      assert.equal(completo.data.priceReferencial, "21.77");
      assert.equal(completo.data.priceStatus, "COMPLETO");
    }

    const incompleto = validateProductInput({
      description: "Trigliceridos 2x100ml",
      priceDivisas: "8,00",
      priceReferencial: "",
    });
    assert.equal(incompleto.ok, true);
    if (incompleto.ok) {
      assert.equal(incompleto.data.priceStatus, "INCOMPLETO");
    }

    const sinPrecio = validateProductInput({
      description: "Colesterol Total 2x100ml",
      priceDivisas: null,
      priceReferencial: undefined,
    });
    assert.equal(sinPrecio.ok, true);
    if (sinPrecio.ok) {
      assert.equal(sinPrecio.data.priceStatus, "SIN_PRECIO");
    }
  });

  it("rechaza precios no numéricos, cero, negativos o descripciones inválidas", () => {
    assert.equal(
      validateProductInput({ description: "Pipeta", priceDivisas: "abc", priceReferencial: "6,00" }).ok,
      false
    );
    assert.equal(
      validateProductInput({ description: "Pipeta", priceDivisas: "0", priceReferencial: "6,00" }).ok,
      false
    );
    assert.equal(
      validateProductInput({ description: "Pipeta", priceDivisas: "-1,00", priceReferencial: "6,00" }).ok,
      false
    );
    assert.equal(validateProductInput({ description: "A" }).ok, false);
    assert.equal(validateCategoryInput({ name: " " }).ok, false);
  });
});
