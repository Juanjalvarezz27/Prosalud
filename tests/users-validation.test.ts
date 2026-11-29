import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  validateCreateUser,
  validatePasswordInput,
  validateUserProfile,
} from "../src/lib/users/validation.ts";

describe("Validaciones de usuarios R18 (1.7)", () => {
  it("acepta datos válidos y normaliza correo a minúsculas", () => {
    const res = validateCreateUser({
      name: "  Carlos Pérez  ",
      email: "  Carlos@ProSalud.local ",
      role: "TRABAJADOR",
      password: "ClaveSegura2026",
    });

    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.data.name, "Carlos Pérez");
      assert.equal(res.data.email, "carlos@prosalud.local");
      assert.equal(res.data.role, "TRABAJADOR");
    }
  });

  it("rechaza nombre corto, correo inválido, rol inválido y clave menor a 8", () => {
    const badName = validateUserProfile({
      name: "A",
      email: "valido@prosalud.local",
      role: "ADMIN",
    });
    assert.equal(badName.ok, false);

    const badEmail = validateUserProfile({
      name: "Ana Pérez",
      email: "no-es-correo",
      role: "TRABAJADOR",
    });
    assert.equal(badEmail.ok, false);

    const badRole = validateUserProfile({
      name: "Ana Pérez",
      email: "ana@prosalud.local",
      role: "SUPERADMIN",
    });
    assert.equal(badRole.ok, false);

    const badPass = validatePasswordInput("1234567");
    assert.equal(badPass.ok, false);
  });
});
