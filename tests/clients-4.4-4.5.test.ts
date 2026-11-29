import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getAuditActionLabel,
  getAuditActionVariant,
} from "../src/lib/audit/labels.ts";
import {
  getPermissionDeniedMessage,
  hasPermission,
} from "../src/lib/auth/permissions.ts";

describe("4.4–4.5 Permisos de edición y auditoría de clientes", () => {
  it("restringe clients:manage exclusivamente al rol ADMIN (S7 / R12)", () => {
    assert.equal(hasPermission("ADMIN", "clients:manage"), true);
    assert.equal(hasPermission("TRABAJADOR", "clients:manage"), false);
    assert.equal(
      getPermissionDeniedMessage("clients:manage"),
      "Solo el administrador puede editar clientes."
    );
  });

  it("traduce y asigna variantes visuales correctas a auditoría de clientes", () => {
    assert.equal(getAuditActionLabel("CLIENT_CREATED"), "Cliente creado");
    assert.equal(getAuditActionLabel("CLIENT_UPDATED"), "Cliente editado");
    assert.equal(getAuditActionVariant("CLIENT_CREATED"), "success");
    assert.equal(getAuditActionVariant("CLIENT_UPDATED"), "info");
  });
});
