import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma.ts";
import { getQuoteDetail } from "../src/lib/quotes/queries.ts";
import { QUOTE_SEQUENCE_ID } from "../src/lib/quotes/sequence.ts";
import { createQuote, DEFAULT_QUICK_CLIENT_NAME, updateQuote } from "../src/lib/quotes/service.ts";

test("5.7 Inmutabilidad de cotizaciones ante cambios posteriores de precios/tasa y bloqueo si está convertida", async () => {
  const suffix = String(Date.now());
  const prevSeq = await prisma.documentSequence.findUnique({
    where: { id: QUOTE_SEQUENCE_ID },
  });

  // Asegura un usuario actor y una tasa BCV para la prueba
  const actor = await prisma.user.create({
    data: {
      name: `Tester ${suffix}`,
      email: `tester_${suffix}@prosalud.local`,
      passwordHash: "hash_dummy_no_login",
      role: "TRABAJADOR",
    },
  });

  const category = await prisma.category.create({
    data: {
      name: `Cat Test ${suffix}`,
      normalizedName: `cat test ${suffix}`,
    },
  });

  const product = await prisma.product.create({
    data: {
      categoryId: category.id,
      description: `Producto Test ${suffix}`,
      normalizedDescription: `producto test ${suffix}`,
      priceDivisas: "30.00",
      priceReferencial: "40.00",
      priceStatus: "COMPLETO",
      isActive: true,
    },
  });

  const client = await prisma.client.create({
    data: {
      name: `Cliente Test ${suffix}`,
      rif: `J-${suffix.slice(-8)}-1`,
      normalizedRif: `J${suffix.slice(-8)}1`,
      createdById: actor.id,
    },
  });

  const rate = await prisma.bcvRate.create({
    data: {
      value: "40.00000000",
      effectiveDate: "2099-12-30",
      source: "MANUAL",
      createdById: actor.id,
    },
  });

  let createdQuoteId: string | null = null;
  let quickQuoteId: string | null = null;
  let newRateId: string | null = null;

  try {
    const created = await createQuote(
      {
        clientId: client.id,
        lines: [
          {
            productId: product.id,
            quantity: 2,
            discount: { type: "PERCENTAGE", value: "10" },
          },
        ],
      },
      { id: actor.id, name: actor.name }
    );

    assert.equal(created.ok, true);
    if (!created.ok) return;
    createdQuoteId = created.data.id;

    // 1. Cambia precio del producto y agrega una tasa más alta después de guardar
    await prisma.product.update({
      where: { id: product.id },
      data: { priceDivisas: "99.00", priceReferencial: "120.00" },
    });

    const newRate = await prisma.bcvRate.create({
      data: {
        value: "65.00000000",
        effectiveDate: "2099-12-31",
        source: "MANUAL",
        createdById: actor.id,
      },
    });
    newRateId = newRate.id;

    // 2. La cotización vigente mantiene precios en $ congelados y actualiza la tasa/Bs. con la tasa del día
    const futureDay = new Date("2099-12-31T15:00:00.000Z");
    await prisma.quote.update({
      where: { id: createdQuoteId },
      data: { createdAt: new Date("2099-12-30T15:00:00.000Z") },
    });
    const detail = await getQuoteDetail(createdQuoteId, futureDay);
    assert.ok(detail);
    assert.equal(detail.items[0].priceDivisas, "30.00");
    assert.equal(detail.items[0].priceReferencial, "40.00");
    assert.equal(detail.totalRef, 72); // 2 * 40 = 80 - 10% = 72
    assert.equal(detail.totalDivisas, 54); // 2 * 30 = 60 - 10% = 54
    assert.equal(detail.bcvRate, 65);
    assert.equal(detail.bcvRateDate, "2099-12-31");
    assert.equal(detail.totalBs, 4680); // 72 * 65

    // 3. Simula conversión a nota de entrega y verifica que ya no puede editarse (R3)
    await prisma.quote.update({
      where: { id: createdQuoteId },
      data: {
        convertedAt: new Date(),
        convertedToNoteNumber: "05",
      },
    });

    const convertedDetail = await getQuoteDetail(createdQuoteId, futureDay);
    assert.ok(convertedDetail);
    assert.notEqual(convertedDetail.bcvRate, 65);

    const editAttempt = await updateQuote(
      createdQuoteId,
      {
        clientId: client.id,
        lines: [{ productId: product.id, quantity: 1 }],
      }
    );

    assert.equal(editAttempt.ok, false);
    if (!editAttempt.ok) {
      assert.equal(editAttempt.status, 409);
    }

    // 4. Verifica que se puede guardar una cotización rápida sin cliente registrado
    const quickCreated = await createQuote(
      {
        clientId: null,
        quickClientName: "",
        lines: [{ productId: product.id, quantity: 1 }],
      },
      { id: actor.id, name: actor.name }
    );
    assert.equal(quickCreated.ok, true);
    if (quickCreated.ok) {
      quickQuoteId = quickCreated.data.id;
      const quickDetail = await getQuoteDetail(quickQuoteId);
      assert.ok(quickDetail);
      assert.equal(quickDetail.clientId, null);
      assert.equal(quickDetail.clientName, DEFAULT_QUICK_CLIENT_NAME);
      assert.equal(quickDetail.clientRif, null);
    }
  } finally {
    // Limpieza completa de datos de prueba
    if (quickQuoteId) {
      await prisma.quote.deleteMany({ where: { id: quickQuoteId } });
    }
    if (createdQuoteId) {
      await prisma.quote.deleteMany({ where: { id: createdQuoteId } });
    }
    if (newRateId) {
      await prisma.bcvRate.deleteMany({ where: { id: newRateId } });
    }
    await prisma.bcvRate.deleteMany({ where: { id: rate.id } });
    await prisma.client.deleteMany({ where: { id: client.id } });
    await prisma.product.deleteMany({ where: { id: product.id } });
    await prisma.category.deleteMany({ where: { id: category.id } });
    await prisma.user.deleteMany({ where: { id: actor.id } });

    if (prevSeq) {
      await prisma.documentSequence.update({
        where: { id: QUOTE_SEQUENCE_ID },
        data: { current: prevSeq.current },
      });
    } else {
      await prisma.documentSequence.deleteMany({ where: { id: QUOTE_SEQUENCE_ID } });
    }
  }
});
