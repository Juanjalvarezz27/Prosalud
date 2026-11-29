import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { matchesConfirmationPhrase } from "../src/lib/confirmation.ts";

describe("frases de confirmación de acciones sensibles", () => {
  it("acepta la palabra indicada sin distinguir mayúsculas ni espacios externos", () => {
    assert.equal(matchesConfirmationPhrase("  desactivar ", "DESACTIVAR"), true);
  });

  it("no acepta una palabra distinta o incompleta", () => {
    assert.equal(matchesConfirmationPhrase("ELIMINAR", "DESACTIVAR"), false);
    assert.equal(matchesConfirmationPhrase("ELIMINA", "ELIMINAR"), false);
  });
});
