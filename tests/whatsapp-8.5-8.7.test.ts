import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  signPrettyPublicDocToken,
  signPublicDocToken,
  trySignPublicDocPath,
  verifyPublicDocToken,
} from "../src/lib/whatsapp/public-doc-token.ts";
import {
  WHATSAPP_MESSAGE_VARIANT_COUNT,
  buildCollectionReminderWhatsAppMessage,
  buildDeliveryNoteWhatsAppMessage,
  buildQuoteWhatsAppMessage,
  buildWhatsAppUrl,
  resolveWhatsAppPhone,
  sharePdfViaWhatsApp,
} from "../src/lib/whatsapp/share.ts";

const originalFetch = globalThis.fetch;
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
const originalUrlCreate = URL.createObjectURL;
const originalUrlRevoke = URL.revokeObjectURL;

afterEach(() => {
  globalThis.fetch = originalFetch;
  URL.createObjectURL = originalUrlCreate;
  URL.revokeObjectURL = originalUrlRevoke;
  if (originalNavigator) {
    Object.defineProperty(globalThis, "navigator", originalNavigator);
  }
  if (originalWindow) {
    Object.defineProperty(globalThis, "window", originalWindow);
  } else {
    delete (globalThis as Record<string, unknown>).window;
  }
  if (originalDocument) {
    Object.defineProperty(globalThis, "document", originalDocument);
  } else {
    delete (globalThis as Record<string, unknown>).document;
  }
});

describe("8.5 - 8.7 WhatsApp y recordatorios de cobro", () => {
  it("normaliza teléfonos venezolanos y construye enlaces wa.me sin WhatsApp Business API", () => {
    assert.equal(resolveWhatsAppPhone("0414-1234567"), "584141234567");
    assert.equal(resolveWhatsAppPhone("+58 412 9876543"), "584129876543");
    assert.equal(resolveWhatsAppPhone(null), null);
    assert.equal(resolveWhatsAppPhone("12345"), null);

    const url = buildWhatsAppUrl("0414-1234567", "Hola ProSalud");
    assert.equal(url, "https://wa.me/584141234567?text=Hola%20ProSalud");

    assert.throws(() => buildWhatsAppUrl("abc"), /teléfono WhatsApp no es válido/i);
  });

  it("construye mensaje de cotización con ambos totales, tasa BCV a 2 decimales y vigencia de 7 días", () => {
    const msg = buildQuoteWhatsAppMessage({
      quoteNumber: "COT-00012",
      clientName: "Clínica Santa Ana",
      totalDivisas: 78,
      totalBs: 4550,
      bcvRate: 45.5,
      createdAt: "2026-12-01T15:00:00.000Z",
      isConverted: false,
      variantIndex: 0,
    });

    assert.match(msg, /COT-00012/);
    assert.match(msg, /Clínica Santa Ana/);
    assert.match(msg, /\$78,00/);
    assert.match(msg, /4\.550,00 Bs\./);
    assert.match(msg, /45,50 Bs\/\$/);
    assert.match(msg, /08\/12\/2026/);
  });

  it("construye mensaje de nota de entrega para crédito, pagada y anulada", () => {
    const creditMsg = buildDeliveryNoteWhatsAppMessage({
      noteNumber: "0001",
      clientName: "Farmacia Central",
      totalDivisas: 78,
      totalBs: 4000,
      bcvRate: 40,
      pendingRefBalance: 35,
      pendingDivisas: 28,
      dueDate: "2026-12-11",
      isVoided: false,
      variantIndex: 0,
    });
    assert.match(creditMsg, /Nota.*0001/);
    assert.match(creditMsg, /\$28,00 efec\. \$ o \$35,00 ref\./);
    assert.match(creditMsg, /11\/12\/2026/);

    const paidMsg = buildDeliveryNoteWhatsAppMessage({
      noteNumber: "0002",
      clientName: "Farmacia Central",
      totalDivisas: 78,
      totalBs: 4000,
      bcvRate: 40,
      pendingRefBalance: 0,
      pendingDivisas: 0,
      dueDate: "2026-12-11",
      isVoided: false,
      variantIndex: 0,
    });
    assert.match(paidMsg, /Pagada/);

    const voidedMsg = buildDeliveryNoteWhatsAppMessage({
      noteNumber: "0003",
      clientName: "Farmacia Central",
      totalDivisas: 78,
      totalBs: 4000,
      bcvRate: 40,
      pendingRefBalance: 0,
      pendingDivisas: 0,
      dueDate: "2026-12-11",
      isVoided: true,
      variantIndex: 0,
    });
    assert.match(voidedMsg, /ANULADA/);
  });

  it("8.7 genera recordatorio de cobro con saldo total, equivalente en Bs. y vencimientos ordenados", () => {
    const msg = buildCollectionReminderWhatsAppMessage({
      clientName: "Laboratorio Norte",
      totalPendingRef: 35,
      totalPendingDivisas: 28,
      bcvRate: 42,
      openNotes: [
        {
          noteNumber: "0005",
          pendingRefBalance: 15,
          pendingDivisas: 12,
          dueDate: "2026-12-15",
          isOverdue: false,
        },
        {
          noteNumber: "0002",
          pendingRefBalance: 20,
          pendingDivisas: 16,
          dueDate: "2026-12-03",
          isOverdue: true,
        },
      ],
      variantIndex: 0,
    });

    assert.match(msg, /Laboratorio Norte/);
    assert.match(msg, /\$28,00 efec\. \$ o \$35,00 ref\./);
    assert.match(msg, /1\.470,00 Bs\. \(Tasa BCV 42,00 Bs\/\$\)/);
    assert.match(msg, /Nota N° 0002.*03\/12\/2026 - VENCIDA/);
    assert.match(msg, /Nota N° 0005.*15\/12\/2026/);
    assert.ok(msg.indexOf("0002") < msg.indexOf("0005"));
  });

  it("dispone de 10 variaciones únicas para cotizaciones, notas y recordatorios de cobro", () => {
    assert.equal(WHATSAPP_MESSAGE_VARIANT_COUNT, 10);

    const quoteVariants = new Set<string>();
    const noteVariants = new Set<string>();
    const voidedVariants = new Set<string>();
    const reminderVariants = new Set<string>();

    for (let i = 0; i < WHATSAPP_MESSAGE_VARIANT_COUNT; i++) {
      const q = buildQuoteWhatsAppMessage({
        quoteNumber: "COT-00012",
        clientName: "Clínica Santa Ana",
        totalDivisas: 78,
        totalBs: 4550,
        bcvRate: 45.5,
        createdAt: "2026-12-01T15:00:00.000Z",
        publicUrl: "https://prosalud.vercel.app/doc/cot-00012-1234567890abcdef",
        variantIndex: i,
      });
      assert.match(q, /COT-00012/);
      assert.match(q, /\$78,00/);
      assert.match(q, /4\.550,00 Bs\./);
      assert.match(q, /45,50 Bs\/\$/);
      assert.match(q, /08\/12\/2026/);
      assert.match(q, /https:\/\/prosalud\.vercel\.app\/doc\/cot-00012-1234567890abcdef/);
      quoteVariants.add(q);

      const n = buildDeliveryNoteWhatsAppMessage({
        noteNumber: "52",
        clientName: "Farmacia Central",
        totalDivisas: 56.68,
        totalBs: 96781.32,
        bcvRate: 936.68,
        pendingRefBalance: 103.36,
        pendingDivisas: 56.68,
        dueDate: "2026-12-11",
        publicUrl: "https://prosalud.vercel.app/doc/nota-52-1234567890abcdef",
        variantIndex: i,
      });
      assert.match(n, /52/);
      assert.match(n, /\$56,68/);
      assert.match(n, /96\.781,32 Bs\./);
      assert.match(n, /936,68 Bs\/\$/);
      assert.match(n, /11\/12\/2026/);
      assert.match(n, /https:\/\/prosalud\.vercel\.app\/doc\/nota-52-1234567890abcdef/);
      noteVariants.add(n);

      const v = buildDeliveryNoteWhatsAppMessage({
        noteNumber: "51",
        clientName: "Anhelab C.A",
        totalDivisas: 28.65,
        totalBs: 33303.41,
        bcvRate: 50,
        pendingRefBalance: 0,
        pendingDivisas: 0,
        dueDate: "2026-12-11",
        isVoided: true,
        publicUrl: "https://prosalud.vercel.app/doc/nota-51-1234567890abcdef",
        variantIndex: i,
      });
      assert.match(v, /ANULADA/);
      assert.match(v, /51/);
      voidedVariants.add(v);

      const r = buildCollectionReminderWhatsAppMessage({
        clientName: "Laboratorio Norte",
        totalPendingRef: 35,
        totalPendingDivisas: 28,
        bcvRate: 42,
        openNotes: [
          {
            noteNumber: "0002",
            pendingRefBalance: 20,
            pendingDivisas: 16,
            dueDate: "2026-12-03",
            isOverdue: true,
          },
        ],
        variantIndex: i,
      });
      assert.match(r, /\$28,00 efec\. \$ o \$35,00 ref\./);
      assert.match(r, /1\.470,00 Bs\./);
      assert.match(r, /03\/12\/2026 - VENCIDA/);
      reminderVariants.add(r);
    }

    assert.equal(quoteVariants.size, 10);
    assert.equal(noteVariants.size, 10);
    assert.equal(voidedVariants.size, 10);
    assert.equal(reminderVariants.size, 10);
  });

  it("8.6 devuelve needs_phone si el cliente no tiene teléfono válido", async () => {
    const res = await sharePdfViaWhatsApp({
      pdfUrl: "/api/quotes/q1/pdf",
      filename: "COT-0001.pdf",
      phone: null,
      message: "Hola",
    });
    assert.deepEqual(res, { status: "needs_phone" });
  });

  it("8.5 usa compartir nativo con PDF adjunto cuando el navegador móvil lo soporta", async () => {
    const sharedPayloads: ShareData[] = [];
    globalThis.fetch = (async () =>
      new Response(new Blob(["%PDF-1.4"], { type: "application/pdf" }), {
        status: 200,
      })) as typeof fetch;

    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        canShare: (data?: ShareData) => Boolean(data?.files?.length),
        share: async (data: ShareData) => {
          sharedPayloads.push(data);
        },
      },
    });

    const res = await sharePdfViaWhatsApp({
      pdfUrl: "/api/quotes/q-native/pdf",
      cacheKey: "test-native",
      filename: "COT-0099.pdf",
      phone: "0414-1234567",
      message: "Mensaje cotización",
      shareTitle: "Cotización COT-0099",
    });

    assert.deepEqual(res, { status: "shared_native", phone: "584141234567" });
    assert.equal(sharedPayloads.length, 1);
    assert.equal(sharedPayloads[0]?.text, "Mensaje cotización");
    assert.equal(sharedPayloads[0]?.files?.[0]?.name, "COT-0099.pdf");
  });

  it("8.6 en escritorio descarga el PDF y abre wa.me cuando no hay soporte nativo de archivos", async () => {
    const openedUrls: string[] = [];
    let clickedDownload = "";

    globalThis.fetch = (async () =>
      new Response(new Blob(["%PDF-1.4"], { type: "application/pdf" }), {
        status: 200,
      })) as typeof fetch;

    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        canShare: () => false,
      },
    });

    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        open: (url: string) => {
          openedUrls.push(url);
          return null;
        },
      },
    });

    URL.createObjectURL = () => "blob:mock-pdf";
    URL.revokeObjectURL = () => {};

    const fakeLink = {
      href: "",
      download: "",
      click() {
        clickedDownload = this.download;
      },
      remove() {},
    };

    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: {
        createElement: () => fakeLink,
        body: {
          appendChild: () => {},
        },
      },
    });

    const res = await sharePdfViaWhatsApp({
      pdfUrl: "/api/delivery-notes/dn-desktop/pdf",
      cacheKey: "test-desktop",
      filename: "Nota-0001.pdf",
      phone: "+58 424-7654321",
      message: "Nota adjunta",
    });

    assert.deepEqual(res, { status: "opened_fallback", phone: "584247654321" });
    assert.equal(clickedDownload, "Nota-0001.pdf");
    assert.equal(
      openedUrls[0],
      "https://wa.me/584247654321?text=Nota%20adjunta"
    );
  });

  it("genera enlaces cortos legibles (/doc/nota-52-... y /doc/cot-0001-...) y rechaza alteraciones", () => {
    const prevSecret = process.env.AUTH_SECRET;
    process.env.AUTH_SECRET = "prosalud-test-secret-key-123456";
    try {
      const notaToken = signPrettyPublicDocToken("delivery_note", "52");
      assert.match(notaToken, /^nota-52-[0-9a-f]{16}$/);

      const verifiedNota = verifyPublicDocToken(notaToken);
      assert.deepEqual(verifiedNota, {
        version: 2,
        kind: "delivery_note",
        docNumber: "52",
      });

      // Cambiar el número de nota en la URL debe fallar la verificación HMAC
      assert.equal(verifyPublicDocToken(notaToken.replace("nota-52-", "nota-53-")), null);

      const cotPath = trySignPublicDocPath("quote", "COT-00012");
      assert.ok(cotPath);
      assert.match(cotPath, /^\/doc\/cot-00012-[0-9a-f]{16}$/);

      const verifiedCot = verifyPublicDocToken(cotPath.slice("/doc/".length));
      assert.deepEqual(verifiedCot, {
        version: 2,
        kind: "quote",
        docNumber: "COT-00012",
      });

      // Compatibilidad con tokens v1 por ID
      const legacyToken = signPublicDocToken("delivery_note", "dn-123");
      assert.deepEqual(verifyPublicDocToken(legacyToken), {
        version: 1,
        kind: "delivery_note",
        id: "dn-123",
      });
    } finally {
      if (prevSecret === undefined) {
        delete process.env.AUTH_SECRET;
      } else {
        process.env.AUTH_SECRET = prevSecret;
      }
    }
  });

  it("con publicSharePath abre directo wa.me con el enlace firmado sin descargar el PDF automáticamente (móvil y escritorio)", async () => {
    const openedUrls: string[] = [];
    let fetchCalled = false;

    globalThis.fetch = (async () => {
      fetchCalled = true;
      return new Response(new Blob(["%PDF-1.4"]), { status: 200 });
    }) as typeof fetch;

    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36",
      },
    });

    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        location: { origin: "https://prosalud.vercel.app" },
        open: (url: string) => {
          openedUrls.push(url);
          return null;
        },
      },
    });

    const res = await sharePdfViaWhatsApp({
      pdfUrl: "/api/quotes/q1/pdf",
      filename: "COT-0001.pdf",
      phone: "0414-1234567",
      message: "Cotización lista",
      publicSharePath: "/doc/cot-0001-1234567890abcdef",
    });

    assert.equal(fetchCalled, false);
    assert.deepEqual(res, { status: "opened_link", phone: "584141234567" });
    assert.equal(
      openedUrls[0],
      "https://wa.me/584141234567?text=Cotizaci%C3%B3n%20lista%0AVer%20y%20descargar%20PDF%3A%20https%3A%2F%2Fprosalud.vercel.app%2Fdoc%2Fcot-0001-1234567890abcdef"
    );
  });
});
