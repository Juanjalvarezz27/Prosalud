import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatPhoneDisplay,
  normalizeRif,
  normalizeWhatsappPhone,
} from "../src/lib/clients/normalize.ts";
import { validateClientInput } from "../src/lib/clients/validation.ts";
import { hasPermission } from "../src/lib/auth/permissions.ts";

describe("4.3 Normalización y validación de clientes (R18 / S7)", () => {
  it("normaliza RIF venezolano con o sin guiones a la misma clave única", () => {
    const a = normalizeRif("J-30959411-7");
    const b = normalizeRif("j30959411-7");
    const c = normalizeRif("  J 30959411 7 ");

    assert.equal(a.valid, true);
    assert.equal(b.valid, true);
    assert.equal(c.valid, true);

    if (a.valid && b.valid && c.valid) {
      assert.equal(a.rif, "J-30959411-7");
      assert.equal(a.normalizedRif, "J309594117");
      assert.equal(b.normalizedRif, a.normalizedRif);
      assert.equal(c.normalizedRif, a.normalizedRif);
    }
  });

  it("acepta prefijos V, E, J, G, P y C incluyendo cédulas sin verificador", () => {
    const cedula = normalizeRif("V-16464639");
    assert.equal(cedula.valid, true);
    if (cedula.valid) {
      assert.equal(cedula.rif, "V-16464639");
      assert.equal(cedula.normalizedRif, "V16464639");
    }

    for (const sample of ["E-82345678-1", "G-20000123-4", "P-1234567", "C-30123456-0"]) {
      const res = normalizeRif(sample);
      assert.equal(res.valid, true, `Debe aceptar ${sample}`);
    }
  });

  it("rechaza RIF sin prefijo o con longitud inválida", () => {
    const sinPrefijo = normalizeRif("09009188-2");
    assert.equal(sinPrefijo.valid, false);

    const diezDigitos = normalizeRif("J-314119246-9");
    assert.equal(diezDigitos.valid, false);
  });

  it("normaliza 0414-1234567 y 414 1234567 al mismo teléfono WhatsApp", () => {
    const t1 = normalizeWhatsappPhone("0414-1234567");
    const t2 = normalizeWhatsappPhone("414 1234567");
    const t3 = normalizeWhatsappPhone("+58 (414) 123-4567");

    assert.deepEqual(t1, { valid: true, phone: "584141234567" });
    assert.deepEqual(t2, { valid: true, phone: "584141234567" });
    assert.deepEqual(t3, { valid: true, phone: "584141234567" });
    assert.equal(formatPhoneDisplay("584141234567"), "+58 414-1234567");
  });

  it("permite teléfono y dirección opcionales y rechaza teléfonos inválidos", () => {
    const validOptional = validateClientInput({
      name: "  Anhelab   C.A  ",
      rif: "J-40525163-8",
      phone: "",
      address: "   ",
    });

    assert.equal(validOptional.ok, true);
    if (validOptional.ok) {
      assert.equal(validOptional.data.name, "Anhelab C.A");
      assert.equal(validOptional.data.phone, null);
      assert.equal(validOptional.data.address, null);
    }

    const badPhone = validateClientInput({
      name: "Cliente Prueba",
      rif: "V-12345678",
      phone: "12345",
    });
    assert.equal(badPhone.ok, false);
    if (!badPhone.ok) {
      assert.equal(badPhone.field, "phone");
    }
  });

  it("permite crear y consultar clientes a ADMIN y TRABAJADOR (S7)", () => {
    assert.equal(hasPermission("ADMIN", "clients:read"), true);
    assert.equal(hasPermission("ADMIN", "clients:create"), true);
    assert.equal(hasPermission("TRABAJADOR", "clients:read"), true);
    assert.equal(hasPermission("TRABAJADOR", "clients:create"), true);
    assert.equal(hasPermission("TRABAJADOR", "clients:manage"), false);
  });
});
