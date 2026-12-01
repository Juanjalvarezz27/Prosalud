import test from "node:test";
import assert from "node:assert/strict";
import { hasPermission } from "../src/lib/auth/permissions.ts";
import { parseClientListFilters } from "../src/lib/clients/queries.ts";

test("5.3 Filtro activeOnly para selector de clientes en cotización", () => {
  const withActiveOnly = parseClientListFilters({
    q: "Anhelab",
    activeOnly: "true",
    pageSize: "8",
  });

  assert.equal(withActiveOnly.where.isActive, true);
  assert.equal(withActiveOnly.pageSize, 8);
  assert.ok(withActiveOnly.where.OR && withActiveOnly.where.OR.length > 0);

  const defaultFilters = parseClientListFilters({ q: "Anhelab" });
  assert.equal(defaultFilters.where.isActive, undefined);
});

test("5.3 Permisos para crear cliente al vuelo durante cotización (S2 / S7 / R12)", () => {
  for (const role of ["ADMIN", "TRABAJADOR"] as const) {
    assert.equal(hasPermission(role, "quotes:create_edit"), true);
    assert.equal(hasPermission(role, "clients:create"), true);
    assert.equal(hasPermission(role, "clients:read"), true);
  }
});
