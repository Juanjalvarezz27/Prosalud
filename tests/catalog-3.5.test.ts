import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hasPermission } from "../src/lib/auth/permissions.ts";
import { getAuditActionLabel } from "../src/lib/audit/labels.ts";
import { buildPriceAuditDetail, compareProductPrices } from "../src/lib/catalog/price-diff.ts";

describe("3.5 Gestión de productos (admin) y auditoría de precios", () => {
  it("detecta exactamente qué precios cambiaron al centavo sin falsos positivos", () => {
    const unchanged = compareProductPrices({
      previousDivisas: "10.00",
      nextDivisas: "10.0",
      previousReferencial: "12.50",
      nextReferencial: "12.50",
    });
    assert.equal(unchanged.anyChanged, false);
    assert.equal(unchanged.divisasChanged, false);
    assert.equal(unchanged.referencialChanged, false);

    const changed = compareProductPrices({
      previousDivisas: "10.00",
      nextDivisas: "11.00",
      previousReferencial: null,
      nextReferencial: "13.75",
    });
    assert.equal(changed.anyChanged, true);
    assert.equal(changed.divisasChanged, true);
    assert.equal(changed.referencialChanged, true);

    const detail = buildPriceAuditDetail("Glucosa Enzimatica 1x500ml", changed);
    assert.ok(detail.includes("Divisas $10,00 → $11,00"));
    assert.ok(detail.includes("Referencial Sin precio → $13,75"));
  });

  it("restringe gestión de productos a ADMIN y traduce acciones de auditoría", () => {
    assert.equal(hasPermission("ADMIN", "products:manage"), true);
    assert.equal(hasPermission("TRABAJADOR", "products:manage"), false);
    assert.equal(getAuditActionLabel("PRODUCT_CREATED"), "Producto creado");
    assert.equal(getAuditActionLabel("PRODUCT_UPDATED"), "Producto editado");
    assert.equal(getAuditActionLabel("PRODUCT_PRICE_UPDATED"), "Cambio de precio");
    assert.equal(getAuditActionLabel("PRODUCT_DEACTIVATED"), "Producto desactivado");
    assert.equal(getAuditActionLabel("PRODUCT_REACTIVATED"), "Producto reactivado");
  });
});
