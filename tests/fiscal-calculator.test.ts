import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calculateFiscalDocument,
  convertRefUsdToBsCents,
  formatFiscalItemDescription,
} from "../src/lib/fiscal/calculator.ts";
import {
  isValidVenezuelanRif,
  validateFiscalClientData,
} from "../src/lib/fiscal/validation.ts";

describe("Motor de cálculo fiscal SENIAT (calculator.ts)", () => {
  it("Caso 1: todos los ítems gravados al 16% en modo MAS_IVA", () => {
    const res = calculateFiscalDocument({
      tasaBcv: "50.0000",
      modoPrecioCatalogo: "MAS_IVA",
      tipoContribuyente: "ORDINARIO",
      items: [
        {
          descripcion: "Guantes quirúrgicos",
          cantidad: 2,
          precioBs: "100.00",
          tipoImpuesto: "GRAVADO_16",
        },
        {
          descripcion: "Gasas estériles",
          cantidad: 3,
          precioBs: "50.00",
          tipoImpuesto: "GRAVADO_16",
        },
      ],
    });

    assert.equal(res.subtotalExentoBs, "0.00");
    assert.equal(res.baseImponible16Bs, "350.00");
    assert.equal(res.iva16Bs, "56.00");
    assert.equal(res.totalAntesIgtfBs, "406.00");
    assert.equal(res.igtf3Bs, "0.00");
    assert.equal(res.totalBs, "406.00");
    assert.equal(res.totalRefUsdBcv, "8.12");
  });

  it("Caso 2: todos los ítems gravados al 16% en modo IVA_INCLUIDO con cuadre exacto", () => {
    const res = calculateFiscalDocument({
      tasaBcv: "40.0000",
      modoPrecioCatalogo: "IVA_INCLUIDO",
      tipoContribuyente: "ORDINARIO",
      items: [
        {
          descripcion: "Termómetro digital",
          cantidad: 2,
          precioBs: "116.00",
          tipoImpuesto: "GRAVADO_16",
        },
      ],
    });

    assert.equal(res.items[0].precioUnitarioBaseBs, "100.00");
    assert.equal(res.items[0].subtotalBaseBs, "200.00");
    assert.equal(res.baseImponible16Bs, "200.00");
    assert.equal(res.iva16Bs, "32.00");
    assert.equal(res.totalBs, "232.00");
    assert.equal(res.totalRefUsdBcv, "5.80");
  });

  it("Caso 3: mezcla de EXENTO (E) + GRAVADO_16 + REDUCIDO_8", () => {
    const res = calculateFiscalDocument({
      tasaBcv: "50.0000",
      modoPrecioCatalogo: "MAS_IVA",
      tipoContribuyente: "ORDINARIO",
      items: [
        {
          descripcion: "Medicamento esencial",
          cantidad: 2,
          precioBs: "120.00",
          tipoImpuesto: "EXENTO",
        },
        {
          descripcion: "Insumo general",
          cantidad: 1,
          precioBs: "200.00",
          tipoImpuesto: "GRAVADO_16",
        },
        {
          descripcion: "Servicio reducido",
          cantidad: 1,
          precioBs: "100.00",
          tipoImpuesto: "REDUCIDO_8",
        },
      ],
    });

    assert.equal(res.subtotalExentoBs, "240.00");
    assert.equal(res.baseImponible16Bs, "200.00");
    assert.equal(res.iva16Bs, "32.00");
    assert.equal(res.baseImponible8Bs, "100.00");
    assert.equal(res.iva8Bs, "8.00");
    assert.equal(res.totalBs, "580.00");
    assert.equal(
      formatFiscalItemDescription("Medicamento esencial", "EXENTO"),
      "Medicamento esencial (E)"
    );
    assert.equal(
      formatFiscalItemDescription("Medicamento esencial (E)", "EXENTO"),
      "Medicamento esencial (E)"
    );
  });

  it("Caso 4: Contribuyente ESPECIAL con pago parcial en divisas vs ORDINARIO", () => {
    const especial = calculateFiscalDocument({
      tasaBcv: "50.0000",
      modoPrecioCatalogo: "MAS_IVA",
      tipoContribuyente: "ESPECIAL",
      montoDivisasBs: "500.00",
      items: [
        {
          descripcion: "Equipo médico",
          cantidad: 1,
          precioBs: "1000.00",
          tipoImpuesto: "GRAVADO_16",
        },
      ],
    });

    assert.equal(especial.totalAntesIgtfBs, "1160.00");
    assert.equal(especial.baseIgtfBs, "500.00");
    assert.equal(especial.igtf3Bs, "15.00");
    assert.equal(especial.totalBs, "1175.00");

    const ordinario = calculateFiscalDocument({
      tasaBcv: "50.0000",
      modoPrecioCatalogo: "MAS_IVA",
      tipoContribuyente: "ORDINARIO",
      montoDivisasBs: "500.00",
      items: [
        {
          descripcion: "Equipo médico",
          cantidad: 1,
          precioBs: "1000.00",
          tipoImpuesto: "GRAVADO_16",
        },
      ],
    });

    assert.equal(ordinario.baseIgtfBs, "0.00");
    assert.equal(ordinario.igtf3Bs, "0.00");
    assert.equal(ordinario.totalBs, "1160.00");
  });

  it("Caso 5: decimales problemáticos (0.1 + 0.2, cantidades fraccionarias y tasa 4 decimales) sin errores float", () => {
    const res = calculateFiscalDocument({
      tasaBcv: "54.3789",
      modoPrecioCatalogo: "MAS_IVA",
      tipoContribuyente: "ORDINARIO",
      items: [
        {
          descripcion: "Reactivo A",
          cantidad: "0.100",
          precioBs: "10.00",
          tipoImpuesto: "EXENTO",
        },
        {
          descripcion: "Reactivo B",
          cantidad: "0.200",
          precioBs: "10.00",
          tipoImpuesto: "EXENTO",
        },
        {
          descripcion: "Reactivo C",
          cantidad: "1.333",
          precioBs: "19.99",
          tipoImpuesto: "GRAVADO_16",
        },
      ],
    });

    // 0.1*10 + 0.2*10 = 3.00 exacto
    assert.equal(res.subtotalExentoBs, "3.00");
    // 1.333 * 19.99 = 26.64667 -> 26.65
    assert.equal(res.baseImponible16Bs, "26.65");
    // 26.65 * 0.16 = 4.264 -> 4.26
    assert.equal(res.iva16Bs, "4.26");
    // 3.00 + 26.65 + 4.26 = 33.91
    assert.equal(res.totalBs, "33.91");
    // 33.91 / 54.3789 = 0.623587... -> 0.62
    assert.equal(res.totalRefUsdBcv, "0.62");

    // Conversión USD referencial -> Bs. exacta
    const bsCents = convertRefUsdToBsCents("12.35", 5437890000n);
    // 12.35 * 54.3789 = 671.579415 -> 671.58
    assert.equal(bsCents, 67158n);
  });

  it("valida RIF venezolano y bloquea ausencia de domicilio fiscal", () => {
    assert.equal(isValidVenezuelanRif("J-50435652-2"), true);
    assert.equal(isValidVenezuelanRif("V-12345678"), true);
    assert.equal(isValidVenezuelanRif("INVALIDO"), false);

    const missingDom = validateFiscalClientData({
      clienteNombre: "Clínica Test, C.A.",
      clienteRif: "J-12345678-9",
      clienteDomicilioFiscal: "",
      clienteTelefono: "+58 412-0000000",
    });
    assert.equal(missingDom.ok, false);
  });
});
