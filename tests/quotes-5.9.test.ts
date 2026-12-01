import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma.ts";
import { purgeExpiredQuotes } from "../src/lib/quotes/queries.ts";

test("5.9 Expiración automática de cotizaciones — Anexo A.3 punto 4 (R3 / R17 / S17)", async () => {
  const suffix = String(Date.now());
  const seqA = Number(`91${suffix.slice(-5)}1`);
  const seqB = Number(`91${suffix.slice(-5)}2`);
  const rollbackMessage = "ROLLBACK_QUOTES_EXPIRY_TEST";

  try {
    await prisma.$transaction(async (tx) => {
      // Ambas creadas el 01/12/2026 a las 23:30 hora Caracas (= 02/12/2026 03:30 UTC)
      const createdDec01LateCaracas = new Date("2026-12-02T03:30:00.000Z");

      const quoteUnconverted = await tx.quote.create({
        data: {
          sequenceNumber: seqA,
          quoteNumber: `COT-TEST-A-${suffix}`,
          clientNameSnapshot: "Cliente Vigencia A",
          bcvRateSnapshot: "40.00000000",
          bcvRateDateSnapshot: "2026-12-01",
          subtotalRef: "100.00",
          subtotalDivisas: "78.00",
          totalRef: "100.00",
          totalDivisas: "78.00",
          totalBs: "4000.00",
          creatorNameSnapshot: "Tester",
          createdAt: createdDec01LateCaracas,
        },
      });

      const quoteConverted = await tx.quote.create({
        data: {
          sequenceNumber: seqB,
          quoteNumber: `COT-TEST-B-${suffix}`,
          clientNameSnapshot: "Cliente Vigencia B",
          bcvRateSnapshot: "40.00000000",
          bcvRateDateSnapshot: "2026-12-01",
          subtotalRef: "100.00",
          subtotalDivisas: "78.00",
          totalRef: "100.00",
          totalDivisas: "78.00",
          totalBs: "4000.00",
          creatorNameSnapshot: "Tester",
          createdAt: createdDec01LateCaracas,
          convertedAt: new Date("2026-12-05T03:00:00.000Z"),
          convertedToNoteNumber: "99",
        },
      });

      const dec08EndCaracas = new Date("2026-12-09T03:59:00.000Z");
      await purgeExpiredQuotes(dec08EndCaracas, tx);

      const aliveA = await tx.quote.findUnique({
        where: { id: quoteUnconverted.id },
      });
      const aliveB = await tx.quote.findUnique({
        where: { id: quoteConverted.id },
      });
      assert.ok(
        aliveA,
        "La cotización no convertida debe seguir válida al final del 08/12 (Caracas)"
      );
      assert.ok(aliveB, "La cotización convertida debe conservarse");

      const dec09StartCaracas = new Date("2026-12-09T04:00:00.000Z");
      await purgeExpiredQuotes(dec09StartCaracas, tx);

      const afterA = await tx.quote.findUnique({
        where: { id: quoteUnconverted.id },
      });
      const afterB = await tx.quote.findUnique({
        where: { id: quoteConverted.id },
      });
      assert.equal(
        afterA,
        null,
        "La cotización no convertida debe eliminarse el 09/12 a las 00:00 (S17)"
      );
      assert.ok(afterB, "La cotización convertida debe conservarse (R3 / A.3.4)");

      throw new Error(rollbackMessage);
    });
    assert.fail("La prueba debía revertir su transacción de aislamiento.");
  } catch (error) {
    assert.ok(error instanceof Error);
    assert.equal(error.message, rollbackMessage);
  }
});
