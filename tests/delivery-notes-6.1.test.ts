import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma.ts";
import {
  formatDeliveryNoteNumber,
  getNextDeliveryNoteSequence,
} from "../src/lib/delivery-notes/sequence.ts";
import { computeDeliveryNoteLineAllocations } from "../src/lib/delivery-notes/balances.ts";
import { calculateQuoteTotals } from "../src/lib/quotes/totals.ts";

describe("6.1 Numeración de notas de entrega desde 00 y saldos iniciales", () => {
  const testSeqIds: string[] = [];

  after(async () => {
    if (testSeqIds.length > 0) {
      await prisma.documentSequence.deleteMany({
        where: { id: { in: testSeqIds } },
      });
    }
    await prisma.$disconnect();
  });

  it("formatea la primera nota como 00 y escala sin límite superior", () => {
    assert.equal(formatDeliveryNoteNumber(0), "00");
    assert.equal(formatDeliveryNoteNumber(1), "01");
    assert.equal(formatDeliveryNoteNumber(9), "09");
    assert.equal(formatDeliveryNoteNumber(10), "10");
    assert.equal(formatDeliveryNoteNumber(125), "125");
    assert.throws(() => formatDeliveryNoteNumber(-1), RangeError);
  });

  it("arranca exactamente en 00 y resiste concurrencia sin duplicados ni saltos (R10 / S6)", async () => {
    const seqId = `TEST_DN_SEQ_${Date.now()}`;
    testSeqIds.push(seqId);

    const first = await getNextDeliveryNoteSequence(undefined, seqId);
    assert.equal(first.sequenceNumber, 0);
    assert.equal(first.noteNumber, "00");

    const batch = await Promise.all(
      Array.from({ length: 10 }, () =>
        getNextDeliveryNoteSequence(undefined, seqId)
      )
    );
    const numbers = batch
      .map((item) => item.sequenceNumber)
      .sort((a, b) => a - b);

    assert.deepEqual(numbers, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("asigna saldo referencial inicial igual al total referencial neto por línea incluso con descuento global", () => {
    const totals = calculateQuoteTotals(
      [
        { productId: "p1", quantity: 2, priceDivisas: "8.00", priceReferencial: "10.00" },
        { productId: "p2", quantity: 1, priceDivisas: "8.00", priceReferencial: "10.00" },
      ],
      "40.00",
      { type: "FIXED_AMOUNT", value: "5.00" }
    );

    const allocations = computeDeliveryNoteLineAllocations(totals);
    const sumPendingRef = allocations.reduce((acc, a) => acc + a.pendingRefCents, 0n);
    const sumNetDivisas = allocations.reduce((acc, a) => acc + a.netDivisasCents, 0n);

    assert.equal(sumPendingRef, totals.totalRefCents);
    assert.equal(sumNetDivisas, totals.totalDivisasCents);
    assert.equal(allocations[0].pendingRefCents, allocations[0].netRefCents);
    assert.equal(allocations[1].pendingRefCents, allocations[1].netRefCents);
  });
});
