import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma.ts";
import { hasPermission } from "../src/lib/auth/permissions.ts";
import { getActiveBcvRate } from "../src/lib/bcv/service.ts";
import {
  createDirectDeliveryNote,
  voidDeliveryNote,
} from "../src/lib/delivery-notes/service.ts";

describe("6.6 Anulación de notas de entrega (R11 / R12)", () => {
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
        name: `Admin Void ${suffix}`,
        email: `test_void_${suffix}@prosalud.local`,
        passwordHash: "hash_dummy",
        role: "ADMIN",
      },
    });
    createdUserIds.push(user.id);
    actor = { id: user.id, name: user.name };

    const rif = `J-${String(suffix).slice(-8)}-2`;
    const client = await prisma.client.create({
      data: {
        name: `Cliente Void ${suffix}`,
        rif,
        normalizedRif: rif.toLowerCase(),
        createdById: user.id,
      },
    });
    createdClientIds.push(client.id);
    clientId = client.id;

    const category = await prisma.category.create({
      data: {
        name: `Cat Void ${suffix}`,
        normalizedName: `cat void ${suffix}`,
      },
    });
    createdCategoryIds.push(category.id);

    const product = await prisma.product.create({
      data: {
        categoryId: category.id,
        description: `Producto Void ${suffix}`,
        normalizedDescription: `producto void ${suffix}`,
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
      await prisma.auditLog.deleteMany({
        where: { entity: "DeliveryNote", entityId: { in: createdNoteIds } },
      });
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

  it("restringe notes:void a ADMIN, exige motivo y conserva la nota visible con auditoría", async () => {
    assert.equal(hasPermission("TRABAJADOR", "notes:void"), false);
    assert.equal(hasPermission("ADMIN", "notes:void"), true);

    const created = await createDirectDeliveryNote(
      { clientId, lines: [{ productId, quantity: 1 }] },
      actor
    );
    assert.equal(created.ok, true);
    if (!created.ok) return;
    createdNoteIds.push(created.data.id);

    const emptyReason = await voidDeliveryNote(created.data.id, "  ", actor);
    assert.equal(emptyReason.ok, false);
    if (!emptyReason.ok) assert.equal(emptyReason.status, 400);

    const voidRes = await voidDeliveryNote(
      created.data.id,
      "Error en cantidad solicitada por el cliente",
      actor
    );
    assert.equal(voidRes.ok, true);

    const doubleVoid = await voidDeliveryNote(
      created.data.id,
      "Segundo intento",
      actor
    );
    assert.equal(doubleVoid.ok, false);
    if (!doubleVoid.ok) assert.equal(doubleVoid.status, 409);

    const note = await prisma.deliveryNote.findUnique({
      where: { id: created.data.id },
    });
    assert.ok(note);
    assert.equal(note.status, "VOIDED");
    assert.equal(note.voidReason, "Error en cantidad solicitada por el cliente");
    assert.equal(note.voidedByNameSnapshot, actor.name);
    assert.ok(note.voidedAt);

    const audit = await prisma.auditLog.findFirst({
      where: { entity: "DeliveryNote", entityId: created.data.id, action: "NOTE_VOIDED" },
    });
    assert.ok(audit);
  });
});
