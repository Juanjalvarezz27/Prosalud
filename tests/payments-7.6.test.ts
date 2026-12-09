import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma.ts";
import { getActiveBcvRate } from "../src/lib/bcv/service.ts";
import {
  convertQuoteToDeliveryNote,
  createDirectDeliveryNote,
} from "../src/lib/delivery-notes/service.ts";
import { getDeliveryNoteDetail } from "../src/lib/delivery-notes/queries.ts";
import { createQuote } from "../src/lib/quotes/service.ts";

describe("7.6 Pago al emitir, contado y crédito (R8 / S4 / Anexo A.3)", () => {
  const createdUserIds: string[] = [];
  const createdCategoryIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdClientIds: string[] = [];
  const createdQuoteIds: string[] = [];
  const createdNoteIds: string[] = [];
  const createdBcvIds: string[] = [];

  let actor: { id: string; name: string };
  let clientId: string;
  let productId: string;

  before(async () => {
    const suffix = Date.now();
    const user = await prisma.user.create({
      data: {
        name: `Test 76 ${suffix}`,
        email: `test_76_${suffix}@prosalud.local`,
        passwordHash: "hash_dummy",
        role: "ADMIN",
      },
    });
    createdUserIds.push(user.id);
    actor = { id: user.id, name: user.name };

    const rif = `J-${String(suffix).slice(-8)}-6`;
    const client = await prisma.client.create({
      data: {
        name: `Cliente 76 ${suffix}`,
        rif,
        normalizedRif: rif.toLowerCase(),
        createdById: user.id,
      },
    });
    createdClientIds.push(client.id);
    clientId = client.id;

    const category = await prisma.category.create({
      data: {
        name: `Cat 76 ${suffix}`,
        normalizedName: `cat 76 ${suffix}`,
      },
    });
    createdCategoryIds.push(category.id);

    const product = await prisma.product.create({
      data: {
        categoryId: category.id,
        description: `Producto 76 ${suffix}`,
        normalizedDescription: `producto 76 ${suffix}`,
        priceDivisas: "8.00",
        priceReferencial: "10.00",
        priceStatus: "COMPLETO",
      },
    });
    createdProductIds.push(product.id);
    productId = product.id;

    const active = await getActiveBcvRate();
    if (!active) {
      const bcv = await prisma.bcvRate.create({
        data: {
          value: "40.00000000",
          effectiveDate: "2026-12-01",
          source: "MANUAL",
          createdById: user.id,
        },
      });
      createdBcvIds.push(bcv.id);
    }
  });

  after(async () => {
    if (createdNoteIds.length > 0) {
      await prisma.payment.deleteMany({ where: { deliveryNoteId: { in: createdNoteIds } } });
      await prisma.deliveryNote.deleteMany({ where: { id: { in: createdNoteIds } } });
    }
    if (createdQuoteIds.length > 0) {
      await prisma.quote.deleteMany({ where: { id: { in: createdQuoteIds } } });
    }
    const remainingNotes = await prisma.deliveryNote.count();
    if (remainingNotes === 0) {
      await prisma.documentSequence.deleteMany({ where: { id: "DELIVERY_NOTE" } });
    }
    const remainingQuotes = await prisma.quote.count();
    if (remainingQuotes === 0) {
      await prisma.documentSequence.deleteMany({ where: { id: "QUOTE" } });
    }
    if (createdProductIds.length > 0) {
      await prisma.product.deleteMany({ where: { id: { in: createdProductIds } } });
    }
    if (createdCategoryIds.length > 0) {
      await prisma.category.deleteMany({ where: { id: { in: createdCategoryIds } } });
    }
    if (createdClientIds.length > 0) {
      await prisma.client.deleteMany({ where: { id: { in: createdClientIds } } });
    }
    if (createdBcvIds.length > 0) {
      await prisma.bcvRate.deleteMany({ where: { id: { in: createdBcvIds } } });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  });

  it("emite nota directa pagada completa al emitir como CONTADO con saldo 0,00", async () => {
    const res = await createDirectDeliveryNote(
      {
        clientId,
        lines: [{ productId, quantity: 2 }], // $16.00 divisas / $20.00 ref.
        initialPayment: {
          mode: "BY_AMOUNT",
          methods: [{ method: "CASH_USD", amount: "16.00" }],
        },
      },
      actor
    );

    assert.equal(res.ok, true);
    if (!res.ok) return;
    createdNoteIds.push(res.data.id);

    assert.equal(res.data.status, "PAID");
    assert.equal(res.data.pendingRefBalance, "0.00");
    assert.equal(res.data.paymentTerm, "CONTADO");

    const detail = await getDeliveryNoteDetail(res.data.id);
    assert.ok(detail);
    assert.equal(detail.paymentTerm, "CONTADO");
    assert.equal(detail.status, "PAID");
    assert.equal(detail.payments.length, 1);
  });

  it("emite nota con pago parcial a las 23:30 Caracas (Anexo A.3) como CRÉDITO con vencimiento el 11/12", async () => {
    // 01/12/2026 23:30 Caracas = 02/12/2026 03:30 UTC -> día 0 = 01/12 -> vence 11/12
    const issuedAtCaracasNight = new Date("2026-12-02T03:30:00.000Z");

    const res = await createDirectDeliveryNote(
      {
        clientId,
        lines: [{ productId, quantity: 2 }], // $16.00 divisas / $20.00 ref.
        initialPayment: {
          mode: "BY_AMOUNT",
          methods: [{ method: "CASH_USD", amount: "8.00" }], // cancela $10.00 ref -> queda $10.00 ref
        },
      },
      actor,
      { issuedAt: issuedAtCaracasNight }
    );

    assert.equal(res.ok, true);
    if (!res.ok) return;
    createdNoteIds.push(res.data.id);

    assert.equal(res.data.status, "PENDING");
    assert.equal(res.data.pendingRefBalance, "10.00");
    assert.equal(res.data.paymentTerm, "CREDITO");
    assert.equal(res.data.dueDate, "2026-12-11");

    const detail = await getDeliveryNoteDetail(res.data.id, issuedAtCaracasNight);
    assert.ok(detail);
    assert.equal(detail.paymentTerm, "CREDITO");
    assert.equal(detail.pendingRefBalance, 10);
    assert.equal(detail.pendingDivisas, 8);
    assert.equal(detail.dueDate, "2026-12-11");
  });

  it("convierte cotización con pago inicial y hace rollback atómico si el pago falla", async () => {
    const quoteRes = await createQuote(
      {
        clientId,
        lines: [{ productId, quantity: 1 }], // $8.00 divisas / $10.00 ref
      },
      actor
    );
    assert.equal(quoteRes.ok, true);
    if (!quoteRes.ok) return;
    createdQuoteIds.push(quoteRes.data.id);

    // Intento con sobrepago -> debe fallar sin convertir la cotización
    const badConvert = await convertQuoteToDeliveryNote(
      quoteRes.data.id,
      {
        clientId,
        confirmRateChange: true,
        initialPayment: {
          mode: "BY_AMOUNT",
          methods: [{ method: "CASH_USD", amount: "99.00" }],
        },
      },
      actor
    );
    assert.equal(badConvert.ok, false);

    const quoteStillOpen = await prisma.quote.findUnique({
      where: { id: quoteRes.data.id },
      select: { convertedAt: true },
    });
    assert.equal(quoteStillOpen?.convertedAt, null);

    // Conversión válida con pago total de contado en efectivo $
    const okConvert = await convertQuoteToDeliveryNote(
      quoteRes.data.id,
      {
        clientId,
        confirmRateChange: true,
        initialPayment: {
          mode: "BY_AMOUNT",
          methods: [{ method: "CASH_USD", amount: "8.00" }],
        },
      },
      actor
    );
    assert.equal(okConvert.ok, true);
    if (!okConvert.ok) return;
    createdNoteIds.push(okConvert.data.id);

    assert.equal(okConvert.data.status, "PAID");
    assert.equal(okConvert.data.paymentTerm, "CONTADO");
    assert.equal(okConvert.data.pendingRefBalance, "0.00");
  });
});
