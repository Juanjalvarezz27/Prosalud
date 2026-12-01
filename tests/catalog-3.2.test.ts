import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseProductListFilters } from "../src/lib/catalog/filters.ts";
import { getPriceStatusLabel, getPriceStatusVariant } from "../src/lib/catalog/labels.ts";

describe("3.2 Listado paginado de productos - filtros y etiquetas", () => {
  it("aplica valores por defecto seguros (activos, página 1, tamaño 20)", () => {
    const res = parseProductListFilters({});
    assert.equal(res.page, 1);
    assert.equal(res.pageSize, 20);
    assert.equal(res.filters.status, "active");
    assert.equal(res.where.isActive, true);
    assert.equal(res.where.OR, undefined);
  });

  it("construye filtros por búsqueda, categoría, estado de precio y estado activo", () => {
    const res = parseProductListFilters({
      q: "  Glucosa   Enzimatica ",
      categoryId: "cat_123",
      priceStatus: "incompleto",
      status: "all",
      page: "3",
      pageSize: "50",
    });

    assert.equal(res.page, 3);
    assert.equal(res.pageSize, 50);
    assert.equal(res.filters.q, "Glucosa Enzimatica");
    assert.equal(res.filters.categoryId, "cat_123");
    assert.equal(res.filters.priceStatus, "INCOMPLETO");
    assert.equal(res.filters.status, "all");
    assert.equal(res.where.isActive, undefined);
    assert.equal(res.where.categoryId, "cat_123");
    assert.equal(res.where.priceStatus, "INCOMPLETO");
    assert.ok(Array.isArray(res.where.AND) && res.where.AND.length === 2);
    const singleWord = parseProductListFilters({ q: "Glucosa" });
    assert.ok(Array.isArray(singleWord.where.OR) && singleWord.where.OR.length === 2);
  });

  it("ignora estados de precio inválidos y traduce etiquetas de estado", () => {
    const res = parseProductListFilters({ priceStatus: "DESCONOCIDO", status: "inactive" });
    assert.equal(res.filters.priceStatus, "");
    assert.equal(res.where.priceStatus, undefined);
    assert.equal(res.where.isActive, false);

    assert.equal(getPriceStatusLabel("COMPLETO"), "Completo");
    assert.equal(getPriceStatusVariant("COMPLETO"), "success");
    assert.equal(getPriceStatusLabel("INCOMPLETO"), "Incompleto");
    assert.equal(getPriceStatusVariant("INCOMPLETO"), "warning");
    assert.equal(getPriceStatusLabel("SIN_PRECIO"), "Sin precio");
    assert.equal(getPriceStatusVariant("SIN_PRECIO"), "danger");
  });
});
