import { prisma } from "../prisma.ts";

export const DELIVERY_NOTE_SEQUENCE_ID = "DELIVERY_NOTE";

// Formatea el número correlativo de nota de entrega arrancando en 00 (R10 / S6)
export function formatDeliveryNoteNumber(sequenceNumber: number): string {
  if (sequenceNumber < 0) {
    throw new RangeError("El número de secuencia no puede ser negativo");
  }
  return String(sequenceNumber).padStart(2, "0");
}

// Obtiene el siguiente número de nota de entrega (arranca en 00) de forma atómica y concurrente
export async function getNextDeliveryNoteSequence(
  tx?: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  sequenceId: string = DELIVERY_NOTE_SEQUENCE_ID
): Promise<{ sequenceNumber: number; noteNumber: string }> {
  const client = tx ?? prisma;

  const result = await client.$queryRawUnsafe<Array<{ current: number }>>(
    `
    INSERT INTO "DocumentSequence" ("id", "current", "updatedAt")
    VALUES ($1, 0, NOW())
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
    throw new Error(
      "No se pudo generar el siguiente número de secuencia para notas de entrega"
    );
  }

  const sequenceNumber = row.current;
  return {
    sequenceNumber,
    noteNumber: formatDeliveryNoteNumber(sequenceNumber),
  };
}
