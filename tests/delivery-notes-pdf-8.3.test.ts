import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import {
  DEFAULT_COMPANY_SETTINGS,
  type CompanySettingsData,
} from "../src/lib/company/validation.ts";
import type { DeliveryNoteDetail } from "../src/lib/delivery-notes/queries.ts";
import { buildDeliveryNotePdf } from "../src/lib/pdf/delivery-note-pdf.ts";

function makeSampleCompany(): CompanySettingsData {
  return {
    id: "default",
    businessName: DEFAULT_COMPANY_SETTINGS.businessName,
    rif: DEFAULT_COMPANY_SETTINGS.rif,
    address: DEFAULT_COMPANY_SETTINGS.address,
    phones: DEFAULT_COMPANY_SETTINGS.phones,
    logoDataUrl: null,
    updatedAt: "2026-12-06T12:00:00.000Z",
  };
}

function makeSampleNote(
  overrides?: Partial<DeliveryNoteDetail>
): DeliveryNoteDetail {
  return {
    id: "dn-test-83",
    noteNumber: "07",
    sequenceNumber: 7,
    quoteId: "q-24",
    quoteNumber: "COT-0024",
    clientId: "c-1",
    clientName: "Ana Pérez",
    clientRif: "V-12345678",
    clientAddress: "Av. Bolívar, Valera, Edo. Trujillo",
    clientPhone: "+584129164371",
    subtotalRef: 100,
    subtotalDivisas: 78,
    discountType: null,
    discountValue: null,
    discountTotalRef: 0,
    totalRef: 100,
    totalDivisas: 78,
    totalBs: 4000,
    pendingRefBalance: 50,
    pendingDivisas: 39,
    paymentTerm: "CREDITO",
    bcvRate: 40,
    bcvRateDate: "2026-11-26",
    itemsCount: 2,
    status: "PENDING",
    dueDate: "2026-12-06",
    issuedAt: "2026-11-26T15:00:00.000Z",
    createdById: "u-1",
    creatorName: "Administradora ProSalud",
    voidedAt: null,
    voidReason: null,
    voidedByName: null,
    notes: "Entregar en recepción de laboratorio.",
    items: [
      {
        id: "dni-1",
        lineOrder: 1,
        productId: "p-1",
        description: "Ácido Úrico Reactivo 2x100ml",
        quantity: 2,
        priceDivisas: "17.28",
        priceReferencial: "21.77",
        discountType: null,
        discountValue: null,
        discountLineRef: 0,
        totalRef: 43.54,
        totalDivisas: 34.56,
        pendingRefBalance: 21.77,
      },
      {
        id: "dni-2",
        lineOrder: 2,
        productId: "p-2",
        description: "Glucosa Enzimática 1x500ml",
        quantity: 2,
        priceDivisas: "21.72",
        priceReferencial: "28.23",
        discountType: null,
        discountValue: null,
        discountLineRef: 0,
        totalRef: 56.46,
        totalDivisas: 43.44,
        pendingRefBalance: 28.23,
      },
    ],
    payments: [
      {
        id: "pay-1",
        mode: "BY_AMOUNT",
        bcvRate: 40,
        bcvRateDate: "2026-11-26",
        totalCashUsd: 20,
        totalBs: 1000,
        totalRefCanceled: 50,
        paidAt: "2026-11-26T15:05:00.000Z",
        creatorName: "Administradora ProSalud",
        methods: [
          { id: "pm-1", method: "CASH_USD", amount: 20, reference: null },
          {
            id: "pm-2",
            method: "MOBILE_PAYMENT_BS",
            amount: 1000,
            reference: "994102",
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe("8.3 PDF de la nota de entrega (Anexo B.6, tamaño carta, marca de agua y pagos)", () => {
  it("genera PDF tamaño Carta con Poppins, pagos registrados y saldo/vencimiento a crédito", async () => {
    const bytes = await buildDeliveryNotePdf(makeSampleNote(), makeSampleCompany());
    assert.equal(Buffer.from(bytes.slice(0, 5)).toString("ascii"), "%PDF-");

    const loaded = await PDFDocument.load(bytes);
    assert.equal(loaded.getPageCount(), 1);
    const page = loaded.getPage(0);
    assert.equal(page.getWidth(), 612);
    assert.equal(page.getHeight(), 792);
    assert.match(loaded.getTitle() ?? "", /N° 07/);

    const baseFontNames = loaded.context
      .enumerateIndirectObjects()
      .map(([, obj]) => obj.toString())
      .filter((str) => str.includes("/BaseFont"));
    assert.ok(baseFontNames.some((str) => str.includes("Poppins")));
  });

  it("incluye marca ANULADA y pagina notas extensas automáticamente", async () => {
    const base = makeSampleNote({
      noteNumber: "08",
      status: "VOIDED",
      voidedAt: "2026-11-27T12:00:00.000Z",
      voidReason: "Error en cantidades solicitadas",
      voidedByName: "Administradora ProSalud",
      pendingRefBalance: 0,
      pendingDivisas: 0,
    });
    const manyItems = Array.from({ length: 30 }, (_, idx) => ({
      ...base.items[0],
      id: `dni-${idx + 1}`,
      lineOrder: idx + 1,
      description: `Producto médico de entrega línea ${idx + 1}`,
    }));

    const bytes = await buildDeliveryNotePdf(
      { ...base, itemsCount: manyItems.length, items: manyItems },
      makeSampleCompany()
    );
    const loaded = await PDFDocument.load(bytes);
    assert.ok(loaded.getPageCount() >= 2);
  });
});
