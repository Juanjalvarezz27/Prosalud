import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma.ts";
import { getActiveBcvRate } from "../src/lib/bcv/service.ts";
import {
  createDirectDeliveryNote,
  voidDeliveryNote,
} from "../src/lib/delivery-notes/service.ts";
import {
  getClientAccountSummary,
  listReceivables,
} from "../src/lib/payments/queries.ts";
import { registerDeliveryNotePayment } from "../src/lib/payments/service.ts";

describe("7.8 y 7.9 Estado de cuenta del cliente y panel de cuentas por cobrar", () => {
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
        name: `Test Rec ${suffix}`,
        email: `test_rec_${suffix}@prosalud.local`,
        passwordHash: "hash_dummy",
        role: "ADMIN",
      },
    });
    createdUserIds.push(user.id);
    actor = { id: user.id, name: user.name };

    const rif = `J-${String(suffix).slice(-8)}-9`;
    const client = await prisma.client.create({
      data: {
        name: `Cliente Cobranza ${suffix}`,
        rif,
        normalizedRif: rif.toLowerCase(),
        createdById: user.id,
      },
    });
    createdClientIds.push(client.id);
    clientId = client.id;

    const category = await prisma.category.create({
      data: {
        name: `Cat Rec ${suffix}`,
        normalizedName: `cat rec ${suffix}`,
      },
    });
    createdCategoryIds.push(category.id);

    const product = await prisma.product.create({
      data: {
        categoryId: category.id,
        description: `Producto Rec ${suffix}`,
        normalizedDescription: `producto rec ${suffix}`,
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

  it("excluye notas anuladas y pagadas de cuentas por cobrar y calcula saldo exacto del cliente", async () => {
    // Nota 1: $20 ref con abono de $8 efectivo (= $10 ref) -> queda $10 ref pendiente
    const n1 = await createDirectDeliveryNote(
      { clientId, lines: [{ productId, quantity: 2 }] },
      actor
    );
    assert.equal(n1.ok, true);
    if (!n1.ok) return;
    createdNoteIds.push(n1.data.id);

    await registerDeliveryNotePayment(
      n1.data.id,
      { mode: "BY_AMOUNT", methods: [{ method: "CASH_USD", amount: "8.00" }] },
      actor
    );

    // Nota 2: $10 ref anulada -> no debe sumar deuda
    const n2 = await createDirectDeliveryNote(
      { clientId, lines: [{ productId, quantity: 1 }] },
      actor
    );
    assert.equal(n2.ok, true);
    if (!n2.ok) return;
    createdNoteIds.push(n2.data.id);
    await voidDeliveryNote(n2.data.id, "Anulada en prueba de cobranza", actor);

    // Nota 3: $10 ref pagada completa -> no debe aparecer en cobranza
    const n3 = await createDirectDeliveryNote(
      { clientId, lines: [{ productId, quantity: 1 }] },
      actor
    );
    assert.equal(n3.ok, true);
    if (!n3.ok) return;
    createdNoteIds.push(n3.data.id);
    await registerDeliveryNotePayment(
      n3.data.id,
      { mode: "BY_AMOUNT", methods: [{ method: "CASH_USD", amount: "8.00" }] },
      actor
    );

    const account = await getClientAccountSummary(clientId);
    assert.equal(account.totalPendingRef, 10);
    assert.equal(account.pendingCount, 1);
    assert.equal(account.paidCount, 1);
    assert.equal(account.payments.length, 2);

    const rec = await listReceivables({ clientId });
    assert.equal(rec.items.length, 1);
    assert.equal(rec.items[0].id, n1.data.id);
    assert.equal(rec.items[0].pendingRefBalance, 10);
  });
});
