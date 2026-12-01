import test from "node:test";
import assert from "node:assert/strict";
import { formatQuoteNumber, getNextQuoteSequence } from "../src/lib/quotes/sequence.ts";
import { prisma } from "../src/lib/prisma.ts";

test("5.1 Formato de numeración de cotización", () => {
  assert.equal(formatQuoteNumber(1), "COT-0001");
  assert.equal(formatQuoteNumber(42), "COT-0042");
  assert.equal(formatQuoteNumber(9999), "COT-9999");
  assert.equal(formatQuoteNumber(10000), "COT-10000");
  assert.throws(() => formatQuoteNumber(-1), RangeError);
});

test("5.1 Numeración de cotizaciones segura ante concurrencia (R10 / S6)", async () => {
  const testSequenceId = `QUOTE_TEST_${Date.now()}`;

  try {
    // Ejecuta 10 solicitudes concurrentes de numeración simulando usuarios simultáneos
    const concurrentCalls = Array.from({ length: 10 }, () =>
      getNextQuoteSequence(undefined, testSequenceId)
    );
    const results = await Promise.all(concurrentCalls);

    const numbers = results.map((r) => r.sequenceNumber);
    const quoteNumbers = results.map((r) => r.quoteNumber);

    // Verifica que no haya duplicados
    const uniqueNumbers = new Set(numbers);
    assert.equal(uniqueNumbers.size, 10, "No debe haber números de secuencia repetidos");

    const uniqueQuoteNumbers = new Set(quoteNumbers);
    assert.equal(uniqueQuoteNumbers.size, 10, "No debe haber correlativos COT-* repetidos");

    // Ordenados deben ser exactamente del 1 al 10
    const sorted = [...numbers].sort((a, b) => a - b);
    assert.deepEqual(sorted, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  } finally {
    await prisma.$executeRawUnsafe(
      `DELETE FROM "DocumentSequence" WHERE "id" = $1`,
      testSequenceId
    );
  }
});
