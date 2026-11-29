import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  AUDIT_ACTION_LABELS,
  getAuditActionLabel,
  getAuditActionVariant,
} from "../src/lib/audit/labels.ts";

describe("Etiquetas de auditoría R14 (1.8)", () => {
  it("traduce todas las acciones registradas a español", () => {
    for (const action of Object.keys(AUDIT_ACTION_LABELS)) {
      const label = getAuditActionLabel(action);
      assert.ok(label.length > 3 && label !== action);
    }
  });

  it("asigna variantes visuales coherentes para acciones críticas y de creación", () => {
    assert.equal(getAuditActionVariant("USER_DEACTIVATED"), "danger");
    assert.equal(getAuditActionVariant("NOTE_VOIDED"), "danger");
    assert.equal(getAuditActionVariant("USER_CREATED"), "success");
    assert.equal(getAuditActionVariant("BCV_RATE_MANUAL"), "warning");
  });
});
