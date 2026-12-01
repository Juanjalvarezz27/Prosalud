import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma.ts";
import { getActiveBcvRate } from "../src/lib/bcv/service.ts";
import { getEffectiveBcvRateDateIso } from "../src/lib/dates.ts";
import { createQuote } from "../src/lib/quotes/service.ts";
import {
  convertQuoteToDeliveryNote,
  createDirectDeliveryNote,
  getQuoteConversionPreview,
} from "../src/lib/delivery-notes/service.ts";

describe("6.2 - 6.4 Notas directas, conversión desde cotización y aviso de tasa BCV", () => {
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
        name: `Test DN ${suffix}`,
        email: `test_dn_${suffix}@prosalud.local`,
        passwordHash: "hash_dummy",
        role: "ADMIN",
      },
    });
    createdUserIds.push(user.id);
    actor = { id: user.id, name: user.name };

    const rif = `J-${String(suffix).slice(-8)}-1`;
    const client = await prisma.client.create({
      data: {
        name: `Cliente Nota ${suffix}`,
        rif,
        normalizedRif: rif.toLowerCase(),
        createdById: user.id,
      },
    });
    createdClientIds.push(client.id);
    clientId = client.id;

    const category = await prisma.category.create({
      data: {
        name: `Cat DN ${suffix}`,
        normalizedName: `cat dn ${suffix}`,
      },
    });
    createdCategoryIds.push(category.id);

    const product = await prisma.product.create({
      data: {
        categoryId: category.id,
        description: `Producto Nota ${suffix}`,
        normalizedDescription: `producto nota ${suffix}`,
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
          effectiveDate: "2026-11-30",
          source: "MANUAL",
          createdById: user.id,
        },
      });
      createdBcvIds.push(bcv.id);
    }
  });

  after(async () => {
    if (createdNoteIds.length > 0) {
      await prisma.deliveryNote.deleteMany({ where: { id: { in: createdNoteIds } } });
    }
    const remainingNotes = await prisma.deliveryNote.count();
    if (remainingNotes === 0) {
      await prisma.documentSequence.deleteMany({ where: { id: "DELIVERY_NOTE" } });
    }
    if (createdQuoteIds.length > 0) {
      await prisma.quote.deleteMany({ where: { id: { in: createdQuoteIds } } });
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

  it("6.2 exige cliente formal registrado y guarda observaciones en nota directa", async () => {
    const missingClientRes = await createDirectDeliveryNote(
      {
        clientId: "",
        lines: [{ productId, quantity: 1 }],
      },
      actor
    );
    assert.equal(missingClientRes.ok, false);
    if (!missingClientRes.ok) {
      assert.equal(missingClientRes.status, 400);
    }

    const res = await createDirectDeliveryNote(
      {
        clientId,
        lines: [{ productId, quantity: 3 }],
        globalDiscount: { type: "FIXED_AMOUNT", value: "5.00" },
        notes: "Entregar en recepción principal",
      },
      actor
    );

    assert.equal(res.ok, true);
    if (!res.ok) return;
    createdNoteIds.push(res.data.id);

    const note = await prisma.deliveryNote.findUnique({
      where: { id: res.data.id },
      include: { items: true },
    });
    assert.ok(note);
    assert.equal(note.notes, "Entregar en recepción principal");
    assert.equal(Number(note.totalRef).toFixed(2), "25.00");
    assert.equal(Number(note.pendingRefBalance).toFixed(2), "25.00");
    assert.equal(note.items.length, 1);
    assert.equal(Number(note.items[0].pendingRefBalance).toFixed(2), "25.00");
    assert.equal(note.status, "PENDING");
  });

  it("6.3 exige cliente formal al convertir presupuesto rápido", async () => {
    const quickQuote = await createQuote(
      {
        clientId: null,
        quickClientName: "Consulta WhatsApp",
        lines: [{ productId, quantity: 1 }],
      },
      actor
    );
    assert.equal(quickQuote.ok, true);
    if (!quickQuote.ok) return;
    createdQuoteIds.push(quickQuote.data.id);

    const blocked = await convertQuoteToDeliveryNote(
      quickQuote.data.id,
      { confirmRateChange: true },
      actor
    );
    assert.equal(blocked.ok, false);
    if (!blocked.ok) {
      assert.equal(blocked.status, 400);
    }

    const okConvert = await convertQuoteToDeliveryNote(
      quickQuote.data.id,
      { clientId, confirmRateChange: true, notes: "Cliente formalizado al emitir" },
      actor
    );
    assert.equal(okConvert.ok, true);
    if (!okConvert.ok) return;
    createdNoteIds.push(okConvert.data.id);

    const note = await prisma.deliveryNote.findUnique({
      where: { id: okConvert.data.id },
    });
    assert.ok(note);
    assert.equal(note.clientId, clientId);
    assert.equal(note.notes, "Cliente formalizado al emitir");
  });

  it("6.3 y 6.4 convierte cotización, detecta cambio de tasa BCV, conserva precios cotizados e impide doble conversión", async () => {
    const quoteRes = await createQuote(
      {
        clientId,
        lines: [{ productId, quantity: 2 }],
      },
      actor
    );
    assert.equal(quoteRes.ok, true);
    if (!quoteRes.ok) return;
    createdQuoteIds.push(quoteRes.data.id);

    // Modificamos el precio del catálogo y registramos una tasa BCV nueva (6.4 / R4)
    await prisma.product.update({
      where: { id: productId },
      data: { priceDivisas: "99.00", priceReferencial: "120.00" },
    });

    const newRate = await prisma.bcvRate.create({
      data: {
        value: "50.00000000",
        effectiveDate: getEffectiveBcvRateDateIso(),
        source: "MANUAL",
        createdById: actor.id,
      },
    });
    createdBcvIds.push(newRate.id);

    const previewRes = await getQuoteConversionPreview(quoteRes.data.id);
    assert.equal(previewRes.ok, true);
    if (!previewRes.ok) return;

    assert.equal(previewRes.data.rateChanged, true);
    assert.equal(previewRes.data.newTotalBs, "1000.00"); // 20.00 * 50.00

    // Si confirmRateChange es false, exige confirmación (S3)
    const blockedRes = await convertQuoteToDeliveryNote(
      quoteRes.data.id,
      { confirmRateChange: false },
      actor
    );
    assert.equal(blockedRes.ok, false);
    if (!blockedRes.ok) {
      assert.equal(blockedRes.status, 409);
    }

    // Conversión confirmada + intento simultáneo de segunda conversión
    const [conv1, conv2] = await Promise.all([
      convertQuoteToDeliveryNote(quoteRes.data.id, { confirmRateChange: true }, actor),
      convertQuoteToDeliveryNote(quoteRes.data.id, { confirmRateChange: true }, actor),
    ]);

    const successes = [conv1, conv2].filter((r) => r.ok);
    const failures = [conv1, conv2].filter((r) => !r.ok);

    assert.equal(successes.length, 1);
    assert.equal(failures.length, 1);

    const winner = successes[0];
    if (!winner.ok) return;
    createdNoteIds.push(winner.data.id);

    const note = await prisma.deliveryNote.findUnique({
      where: { id: winner.data.id },
      include: { items: true },
    });
    assert.ok(note);
    assert.equal(note.quoteId, quoteRes.data.id);
    assert.equal(Number(note.totalRef).toFixed(2), "20.00"); // Conservó el precio de la cotización, no 120.00
    assert.equal(Number(note.totalBs).toFixed(2), "1000.00"); // Usó la tasa BCV vigente (50.00)
    assert.equal(Number(note.items[0].priceRefSnapshot).toFixed(2), "10.00");
  });
});
