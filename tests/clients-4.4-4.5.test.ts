import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getPermissionDeniedMessage,
  hasPermission,
} from "../src/lib/auth/permissions.ts";

describe("4.4–4.5 Permisos de edición de clientes", () => {
  it("restringe clients:manage exclusivamente al rol ADMIN (S7 / R12)", () => {
    assert.equal(hasPermission("ADMIN", "clients:manage"), true);
    assert.equal(hasPermission("TRABAJADOR", "clients:manage"), false);
    assert.equal(
      getPermissionDeniedMessage("clients:manage"),
      "Solo el administrador puede editar clientes."
    );
  });

});
