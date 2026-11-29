import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hasProductHistory } from "../src/lib/catalog/deletion.ts";

describe("eliminación de productos sin historial", () => {
  it("permite eliminar productos que solo tienen el registro de creación", () => {
    assert.equal(hasProductHistory(["PRODUCT_CREATED"]), false);
  });

  it("bloquea la eliminación cuando existe cualquier actividad posterior", () => {
    assert.equal(
      hasProductHistory(["PRODUCT_CREATED", "PRODUCT_PRICE_UPDATED"]),
      true
    );
    assert.equal(hasProductHistory(["PRODUCT_DEACTIVATED"]), true);
  });
});
