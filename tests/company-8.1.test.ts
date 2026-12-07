import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { hasPermission } from "../src/lib/auth/permissions.ts";
import { getCompanySettings, updateCompanySettings } from "../src/lib/company/service.ts";
import {
  COMPANY_LOGO_MAX_DATA_URL_LEN,
  DEFAULT_COMPANY_SETTINGS,
  normalizeCompanyPhones,
  validateCompanyInput,
  type CompanySettingsData,
} from "../src/lib/company/validation.ts";

describe("8.1 Configuración de empresa (R12 / R18)", () => {
  let snapshot: CompanySettingsData | null = null;

  before(async () => {
    snapshot = await getCompanySettings();
  });

  after(async () => {
    if (!snapshot) return;
    await updateCompanySettings({
      businessName: snapshot.businessName,
      rif: snapshot.rif,
      address: snapshot.address,
      phones: snapshot.phones,
      logoDataUrl: snapshot.logoDataUrl,
    });
  });

  it("restringe la edición de empresa exclusivamente a ADMIN (R12)", () => {
    assert.equal(hasPermission("ADMIN", "company:manage"), true);
    assert.equal(hasPermission("TRABAJADOR", "company:manage"), false);
  });

  it("normaliza múltiples teléfonos venezolanos y valida campos fiscales y logo", () => {
    const phones = normalizeCompanyPhones("+58 412 2230842 / 04141234567");
    assert.equal(phones.valid, true);
    if (phones.valid) {
      assert.equal(phones.phones, "+58 412-2230842 / +58 414-1234567");
    }

    const shortName = validateCompanyInput({
      businessName: "A",
      rif: DEFAULT_COMPANY_SETTINGS.rif,
      address: DEFAULT_COMPANY_SETTINGS.address,
      phones: DEFAULT_COMPANY_SETTINGS.phones,
    });
    assert.equal(shortName.ok, false);
    if (!shortName.ok) assert.equal(shortName.field, "businessName");

    const badRif = validateCompanyInput({
      businessName: DEFAULT_COMPANY_SETTINGS.businessName,
      rif: "X-12345",
      address: DEFAULT_COMPANY_SETTINGS.address,
    });
    assert.equal(badRif.ok, false);
    if (!badRif.ok) assert.equal(badRif.field, "rif");

    const badLogoType = validateCompanyInput({
      businessName: DEFAULT_COMPANY_SETTINGS.businessName,
      rif: DEFAULT_COMPANY_SETTINGS.rif,
      address: DEFAULT_COMPANY_SETTINGS.address,
      logoDataUrl: "data:image/svg+xml;base64,PHN2Zz4=",
    });
    assert.equal(badLogoType.ok, false);
    if (!badLogoType.ok) assert.equal(badLogoType.field, "logoDataUrl");

    const oversizedLogo = validateCompanyInput({
      businessName: DEFAULT_COMPANY_SETTINGS.businessName,
      rif: DEFAULT_COMPANY_SETTINGS.rif,
      address: DEFAULT_COMPANY_SETTINGS.address,
      logoDataUrl: `data:image/png;base64,${"A".repeat(COMPANY_LOGO_MAX_DATA_URL_LEN)}`,
    });
    assert.equal(oversizedLogo.ok, false);
    if (!oversizedLogo.ok) assert.equal(oversizedLogo.field, "logoDataUrl");
  });

  it("precarga datos oficiales de ProSalud y persiste ediciones reales", async () => {
    const initial = await getCompanySettings();
    assert.equal(initial.businessName, "ProSalud Servicios Integrales, C.A.");
    assert.equal(initial.rif, "J-50435652-2");
    assert.equal(initial.phones, "+58 412-2230842");
    assert.match(initial.address, /Av 6 Edif Chama Piso 1 Apt A-1/);

    const tinyPng =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const updated = await updateCompanySettings({
      businessName: "ProSalud Prueba C.A.",
      rif: "j504356522",
      address: "Av. Bolívar Norte, Edif. Central, Piso 2, Valera",
      phones: "04122230842, +58 424-7001122",
      logoDataUrl: tinyPng,
    });

    assert.equal(updated.ok, true);
    if (updated.ok) {
      assert.equal(updated.data.businessName, "ProSalud Prueba C.A.");
      assert.equal(updated.data.rif, "J-50435652-2");
      assert.equal(updated.data.phones, "+58 412-2230842 / +58 424-7001122");
      assert.equal(updated.data.logoDataUrl, tinyPng);
    }

    const reloaded = await getCompanySettings();
    assert.equal(reloaded.businessName, "ProSalud Prueba C.A.");
    assert.equal(reloaded.logoDataUrl, tinyPng);
  });
});
