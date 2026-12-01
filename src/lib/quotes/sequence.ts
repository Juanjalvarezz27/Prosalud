import { prisma } from "../prisma.ts";

export const QUOTE_SEQUENCE_ID = "QUOTE";

// Formatea el número correlativo de cotización con prefijo estándar
export function formatQuoteNumber(sequenceNumber: number): string {
  if (sequenceNumber < 0) {
    throw new RangeError("El número de secuencia no puede ser negativo");
  }
  return `COT-${String(sequenceNumber).padStart(4, "0")}`;
}

// Obtiene el siguiente número de secuencia de forma atómica y concurrente
export async function getNextQuoteSequence(
  tx?: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  sequenceId: string = QUOTE_SEQUENCE_ID
): Promise<{ sequenceNumber: number; quoteNumber: string }> {
  const client = tx ?? prisma;

  // Usa UPDATE ... RETURNING o INSERT ON CONFLICT para garantizar atomicidad bajo aislamiento Serializable o Read Committed
  const result = await client.$queryRawUnsafe<Array<{ current: number }>>(
    `
    INSERT INTO "DocumentSequence" ("id", "current", "updatedAt")
    VALUES ($1, 1, NOW())
    ON CONFLICT ("id")
    DO UPDATE SET
      "current" = "DocumentSequence"."current" + 1,
      "updatedAt" = NOW()
    RETURNING "current";
    `,
    sequenceId
  );

  const row = result[0];
  if (!row || typeof row.current !== "number") {
    throw new Error("No se pudo generar el siguiente número de secuencia para cotizaciones");
  }

  const sequenceNumber = row.current;
  return {
    sequenceNumber,
    quoteNumber: formatQuoteNumber(sequenceNumber),
  };
}
