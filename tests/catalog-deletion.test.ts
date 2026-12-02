import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hasProductDocuments } from "../src/lib/catalog/deletion.ts";

describe("eliminación de productos", () => {
  it("permite eliminar productos que no aparecen en documentos", () => {
    assert.equal(
      hasProductDocuments({ quoteItems: 0, deliveryNoteItems: 0 }),
      false
    );
  });

  it("impide eliminar productos referenciados por una cotización o nota", () => {
    assert.equal(
      hasProductDocuments({ quoteItems: 1, deliveryNoteItems: 0 }),
      true
    );
    assert.equal(
      hasProductDocuments({ quoteItems: 0, deliveryNoteItems: 1 }),
      true
    );
  });
});
