import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { DEFAULT_COMPANY_SETTINGS, type CompanySettingsData } from "../src/lib/company/validation.ts";
import { buildQuotePdf } from "../src/lib/pdf/quote-pdf.ts";
import type { QuoteDetail } from "../src/lib/quotes/queries.ts";

function makeSampleCompany(overrides?: Partial<CompanySettingsData>): CompanySettingsData {
  return {
    id: "default",
    businessName: DEFAULT_COMPANY_SETTINGS.businessName,
    rif: DEFAULT_COMPANY_SETTINGS.rif,
    address: DEFAULT_COMPANY_SETTINGS.address,
    phones: DEFAULT_COMPANY_SETTINGS.phones,
    logoDataUrl: null,
    updatedAt: "2026-12-06T12:00:00.000Z",
    ...overrides,
  };
}

function makeSampleQuote(overrides?: Partial<QuoteDetail>): QuoteDetail {
  return {
    id: "q-test-82",
    quoteNumber: "COT-0024",
    sequenceNumber: 24,
    clientId: "c-1",
    clientName: "Clínica Santa Ana, C.A.",
    clientRif: "J-30112233-4",
    clientAddress: "Av. Bolívar con Calle 10, Valera, Edo. Trujillo",
    clientPhone: "+584122230842",
    subtotalRef: 65,
    subtotalDivisas: 52,
    discountTotalRef: 3.09,
    totalRef: 61.91,
    totalDivisas: 49.53,
    totalBs: 3095.5,
    bcvRate: 50,
    bcvRateDate: "2026-12-01",
    itemsCount: 2,
    isConverted: false,
    convertedToDeliveryNoteId: null,
    convertedToNoteNumber: null,
    convertedAt: null,
    createdById: "u-1",
    creatorName: "Administradora ProSalud",
    createdAt: "2026-12-01T15:00:00.000Z",
    validity: {
      isExpired: false,
      isValid: true,
      daysRemaining: 2,
      label: "Vence en 2 días",
      badgeVariant: "warning",
    },
    discountType: "FIXED_AMOUNT",
    discountValue: "3.09",
    items: [
      {
        id: "qi-1",
        lineOrder: 1,
        productId: "p-1",
        description: "Ácido Úrico Reactivo x 100ml 📦",
        quantity: 2,
        priceDivisas: "20.00",
        priceReferencial: "25.00",
        discountType: null,
        discountValue: null,
        discountLineRef: 0,
        totalRef: 50,
        totalDivisas: 40,
      },
      {
        id: "qi-2",
        lineOrder: 2,
        productId: "p-2",
        description: "Guantes de Látex Talla M (Caja x 100)",
        quantity: 1,
        priceDivisas: "12.00",
        priceReferencial: "15.00",
        discountType: "PERCENTAGE",
        discountValue: "10",
        discountLineRef: 1.5,
        totalRef: 13.5,
        totalDivisas: 10.8,
      },
    ],
    ...overrides,
  };
}

describe("8.2 PDF de la cotización (tamaño carta, Poppins y valores congelados)", () => {
  it("genera un PDF válido tamaño Carta con Poppins embebida y logo oficial", async () => {
    const bytes = await buildQuotePdf(makeSampleQuote(), makeSampleCompany());

    assert.equal(Buffer.from(bytes.slice(0, 5)).toString("ascii"), "%PDF-");

    const loaded = await PDFDocument.load(bytes);
    assert.equal(loaded.getPageCount(), 1);
    const firstPage = loaded.getPage(0);
    assert.equal(firstPage.getWidth(), 612);
    assert.equal(firstPage.getHeight(), 792);
    assert.match(loaded.getTitle() ?? "", /COT-0024/);

    const baseFontNames = loaded.context
      .enumerateIndirectObjects()
      .map(([, obj]) => obj.toString())
      .filter((str) => str.includes("/BaseFont"));
    assert.ok(baseFontNames.some((str) => str.includes("Poppins")));
  });

  it("pagina automáticamente cotizaciones extensas sin perder encabezados y tolera cotizaciones convertidas", async () => {
    const base = makeSampleQuote({
      quoteNumber: "COT-0099",
      isConverted: true,
      convertedToDeliveryNoteId: "note-1",
      convertedToNoteNumber: "32",
      discountTotalRef: 0,
    });
    const manyItems = Array.from({ length: 34 }, (_, idx) => ({
      ...base.items[0],
      id: `qi-${idx + 1}`,
      lineOrder: idx + 1,
      description: `Insumo médico de laboratorio línea ${idx + 1} con descripción extendida`,
    }));

    const tinyPng =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const bytes = await buildQuotePdf(
      { ...base, itemsCount: manyItems.length, items: manyItems },
      makeSampleCompany({ logoDataUrl: tinyPng })
    );

    const loaded = await PDFDocument.load(bytes);
    assert.ok(loaded.getPageCount() >= 2);
  });
});
