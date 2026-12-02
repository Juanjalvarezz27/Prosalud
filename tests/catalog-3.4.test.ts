import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hasPermission } from "../src/lib/auth/permissions.ts";
import { validateCategoryInput } from "../src/lib/catalog/validation.ts";

describe("3.4 Gestión de categorías (admin)", () => {
  it("restringe products:manage exclusivamente al rol ADMIN (R12)", () => {
    assert.equal(hasPermission("ADMIN", "products:manage"), true);
    assert.equal(hasPermission("TRABAJADOR", "products:manage"), false);
    assert.equal(hasPermission("TRABAJADOR", "products:read"), true);
  });

  it("valida y normaliza nombres de categoría evitando duplicados por tildes o espacios", () => {
    const a = validateCategoryInput({ name: "  Biotécnica  " });
    const b = validateCategoryInput({ name: "BIOTECNICA" });
    assert.equal(a.ok, true);
    assert.equal(b.ok, true);
    if (a.ok && b.ok) {
      assert.equal(a.data.name, "Biotécnica");
      assert.equal(a.data.normalizedName, b.data.normalizedName);
    }

    assert.equal(validateCategoryInput({ name: "X" }).ok, false);
  });
});
