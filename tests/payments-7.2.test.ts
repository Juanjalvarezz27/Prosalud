import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma.ts";
import { getActiveBcvRate } from "../src/lib/bcv/service.ts";
import {
  createDirectDeliveryNote,
  voidDeliveryNote,
} from "../src/lib/delivery-notes/service.ts";
import { registerDeliveryNotePayment } from "../src/lib/payments/service.ts";
import { validatePaymentMethods } from "../src/lib/payments/validation.ts";

describe("7.2 y 7.10 Pagos atómicos, referencias R18 y concurrencia", () => {
  const createdUserIds: string[] = [];
  const createdCategoryIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdClientIds: string[] = [];
  const createdNoteIds: string[] = [];
  const createdBcvIds: string[] = [];

  let actor: { id: string; name: string };
  let clientId: string;
  let productId: string;

  before(async () => {
    const suffix = Date.now();
    const user = await prisma.user.create({
      data: {
        name: `Test Pay ${suffix}`,
        email: `test_pay_${suffix}@prosalud.local`,
        passwordHash: "hash_dummy",
        role: "ADMIN",
      },
    });
    createdUserIds.push(user.id);
    actor = { id: user.id, name: user.name };

    const rif = `J-${String(suffix).slice(-8)}-7`;
    const client = await prisma.client.create({
      data: {
        name: `Cliente Pago ${suffix}`,
        rif,
        normalizedRif: rif.toLowerCase(),
        createdById: user.id,
      },
    });
    createdClientIds.push(client.id);
    clientId = client.id;

    const category = await prisma.category.create({
      data: {
        name: `Cat Pay ${suffix}`,
        normalizedName: `cat pay ${suffix}`,
      },
    });
    createdCategoryIds.push(category.id);

    const product = await prisma.product.create({
      data: {
        categoryId: category.id,
        description: `Producto Pay ${suffix}`,
        normalizedDescription: `producto pay ${suffix}`,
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
    const remainingNotes = await prisma.deliveryNote.count();
    if (remainingNotes === 0) {
      await prisma.documentSequence.deleteMany({ where: { id: "DELIVERY_NOTE" } });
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

  it("valida referencias obligatorias de 4 a 30 caracteres alfanuméricos (R18)", () => {
    const missingRef = validatePaymentMethods([
      { method: "MOBILE_PAYMENT_BS", amount: "100.00", reference: "123" },
    ]);
    assert.equal(missingRef.ok, false);

    const valid = validatePaymentMethods([
      { method: "CASH_USD", amount: "10.00" },
      { method: "TRANSFER_BS", amount: "200.00", reference: "  ab1234  " },
    ]);
    assert.equal(valid.ok, true);
    if (valid.ok) {
      assert.equal(valid.methods[1].reference, "AB1234");
    }
  });

  it("registra pago combinado atómico, actualiza saldos y resiste concurrencia sin sobrepago (7.10)", async () => {
    const noteRes = await createDirectDeliveryNote(
      { clientId, lines: [{ productId, quantity: 2 }] }, // Total ref: $20.00, divisas: $16.00
      actor
    );
    assert.equal(noteRes.ok, true);
    if (!noteRes.ok) return;
    createdNoteIds.push(noteRes.data.id);

    // Dos usuarios intentan pagar la totalidad simultáneamente: solo uno debe pasar
    const [p1, p2] = await Promise.all([
      registerDeliveryNotePayment(
        noteRes.data.id,
        {
          mode: "BY_AMOUNT",
          methods: [{ method: "CASH_USD", amount: "16.00" }],
        },
        actor
      ),
      registerDeliveryNotePayment(
        noteRes.data.id,
        {
          mode: "BY_AMOUNT",
          methods: [{ method: "CASH_USD", amount: "16.00" }],
        },
        actor
      ),
    ]);

    const okCount = [p1, p2].filter((r) => r.ok).length;
    const failCount = [p1, p2].filter((r) => !r.ok).length;
    assert.equal(okCount, 1);
    assert.equal(failCount, 1);

    const updated = await prisma.deliveryNote.findUnique({
      where: { id: noteRes.data.id },
      include: { items: true, payments: true },
    });
    assert.ok(updated);
    assert.equal(updated.status, "PAID");
    assert.equal(Number(updated.pendingRefBalance).toFixed(2), "0.00");
    assert.equal(Number(updated.items[0].pendingRefBalance).toFixed(2), "0.00");
    assert.equal(updated.payments.length, 1);
  });

  it("impide registrar pagos sobre una nota anulada", async () => {
    const noteRes = await createDirectDeliveryNote(
      { clientId, lines: [{ productId, quantity: 1 }] },
      actor
    );
    assert.equal(noteRes.ok, true);
    if (!noteRes.ok) return;
    createdNoteIds.push(noteRes.data.id);

    await voidDeliveryNote(noteRes.data.id, "Anulada para prueba de bloqueo de pago", actor);

    const payVoid = await registerDeliveryNotePayment(
      noteRes.data.id,
      {
        mode: "BY_AMOUNT",
        methods: [{ method: "CASH_USD", amount: "8.00" }],
      },
      actor
    );
    assert.equal(payVoid.ok, false);
    if (!payVoid.ok) assert.equal(payVoid.status, 409);
  });
});
