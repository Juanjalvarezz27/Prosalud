import {
  calculateCashUsdNeededForRemainingRef,
  calculateRefCanceledByBs,
  calculateRefCanceledByCashUsd,
  convertRefCentsToBsCents,
  type Cents,
  type ScaledRate,
} from "../money.ts";

export interface PayableNoteLine {
  id: string;
  lineOrder: number;
  description: string;
  totalRefCents: Cents;
  totalDivisasCents: Cents;
  totalRefForaneoCents?: Cents | null;
  pendingRefCents: Cents;
}

export type PaymentAllocationInput =
  | {
      mode: "BY_PRODUCTS";
      cashUsdLineIds: string[];
      bsLineIds?: string[];
      bsForaneoLineIds?: string[];
      bsCents?: Cents;
    }
  | {
      mode: "BY_AMOUNT";
      cashUsdCents: Cents;
      bsCents: Cents;
      selectedCashLineIds?: string[];
    };

export interface CalculatedLineApplication {
  deliveryNoteItemId: string;
  description: string;
  previousPendingRefCents: Cents;
  cashUsdAppliedCents: Cents;
  bsAppliedCents: Cents;
  usedForaneo: boolean;
  refCanceledByCashCents: Cents;
  refCanceledByBsCents: Cents;
  totalRefCanceledCents: Cents;
  newPendingRefCents: Cents;
}

export interface PaymentCalculationSuccess {
  ok: true;
  totalCashUsdCents: Cents;
  totalBsCents: Cents;
  totalRefCanceledByCashCents: Cents;
  totalRefCanceledByBsCents: Cents;
  totalRefCanceledCents: Cents;
  previousNotePendingRefCents: Cents;
  newNotePendingRefCents: Cents;
  newNotePendingDivisasCents: Cents;
  equivalentBsRemainingCents: Cents;
  lineApplications: CalculatedLineApplication[];
}

export type PaymentCalculationResult =
  | PaymentCalculationSuccess
  | { ok: false; error: string };

// Motor de cálculo de pagos R5, R6, R7, R15 y R16 (siempre en BigInt exacto)
export function calculatePaymentAllocation(params: {
  lines: PayableNoteLine[];
  bcvRate: ScaledRate;
  input: PaymentAllocationInput;
}): PaymentCalculationResult {
  const { lines, bcvRate, input } = params;

  if (bcvRate <= 0n) {
    return { ok: false, error: "La tasa BCV debe ser mayor que cero." };
  }

  const orderedLines = [...lines].sort((a, b) => a.lineOrder - b.lineOrder);
  const previousNotePendingRefCents = orderedLines.reduce(
    (acc, l) => acc + l.pendingRefCents,
    0n
  );

  if (previousNotePendingRefCents <= 0n) {
    return { ok: false, error: "La nota de entrega ya se encuentra totalmente pagada." };
  }

  const stateByLine = new Map(
    orderedLines.map((line) => [
      line.id,
      {
        line,
        remainingRefCents: line.pendingRefCents,
        cashUsdAppliedCents: 0n,
        bsAppliedCents: 0n,
        usedForaneo: false,
        refCanceledByCashCents: 0n,
        refCanceledByBsCents: 0n,
      },
    ])
  );

  let totalCashUsdCents = 0n;
  let totalBsCents = 0n;

  if (input.mode === "BY_PRODUCTS") {
    const cashLineSet = new Set(input.cashUsdLineIds);
    const bsLineSet = new Set(input.bsLineIds ?? []);
    const bsForaneoLineSet = new Set(input.bsForaneoLineIds ?? []);

    for (const id of cashLineSet) {
      if (bsLineSet.has(id) || bsForaneoLineSet.has(id)) {
        return {
          ok: false,
          error: "Una misma línea no puede marcarse con dos tarifas de pago simultáneamente.",
        };
      }
      const entry = stateByLine.get(id);
      if (!entry || entry.remainingRefCents <= 0n) {
        return {
          ok: false,
          error: "Una de las líneas seleccionadas en efectivo $ no existe o ya no tiene saldo pendiente.",
        };
      }

      const cashNeeded = calculateCashUsdNeededForRemainingRef({
        lineRemainingRefCents: entry.remainingRefCents,
        lineTotalRefCents: entry.line.totalRefCents,
        lineTotalDivisasCents: entry.line.totalDivisasCents,
      });

      entry.cashUsdAppliedCents += cashNeeded;
      entry.refCanceledByCashCents += entry.remainingRefCents;
      entry.remainingRefCents = 0n;
      totalCashUsdCents += cashNeeded;
    }

    if (bsLineSet.size > 0 || bsForaneoLineSet.size > 0) {
      let bsLinesRefSum = 0n;
      const bsEntries: Array<{
        entry: NonNullable<ReturnType<typeof stateByLine.get>>;
        refBaseCents: Cents;
      }> = [];

      for (const id of bsLineSet) {
        if (bsForaneoLineSet.has(id)) {
          return {
            ok: false,
            error: "Una misma línea no puede marcarse simultáneamente en Bs. Ref. y Bs. Foráneo.",
          };
        }
        const entry = stateByLine.get(id);
        if (!entry || entry.remainingRefCents <= 0n) {
          return {
            ok: false,
            error: "Una de las líneas seleccionadas en Bs. no existe o ya no tiene saldo pendiente.",
          };
        }
        const refBase = entry.remainingRefCents;
        entry.refCanceledByBsCents += refBase;
        bsLinesRefSum += refBase;
        entry.remainingRefCents = 0n;
        bsEntries.push({ entry, refBaseCents: refBase });
      }

      for (const id of bsForaneoLineSet) {
        const entry = stateByLine.get(id);
        if (!entry || entry.remainingRefCents <= 0n) {
          return {
            ok: false,
            error: "Una de las líneas seleccionadas en Bs. Foráneo no existe o ya no tiene saldo pendiente.",
          };
        }
        const totalForaneo = entry.line.totalRefForaneoCents;
        if (totalForaneo === null || totalForaneo === undefined || totalForaneo <= 0n) {
          return {
            ok: false,
            error: `El producto "${entry.line.description}" no tiene precio Referencial Foráneo registrado.`,
          };
        }
        const foraneoNeeded = calculateCashUsdNeededForRemainingRef({
          lineRemainingRefCents: entry.remainingRefCents,
          lineTotalRefCents: entry.line.totalRefCents,
          lineTotalDivisasCents: totalForaneo,
        });
        entry.refCanceledByBsCents += entry.remainingRefCents;
        entry.usedForaneo = true;
        bsLinesRefSum += foraneoNeeded;
        entry.remainingRefCents = 0n;
        bsEntries.push({ entry, refBaseCents: foraneoNeeded });
      }

      totalBsCents = convertRefCentsToBsCents(bsLinesRefSum, bcvRate);

      // Distribuye los Bs totales por línea asegurando suma exacta igual a totalBsCents
      let assignedBs = 0n;
      for (let i = 0; i < bsEntries.length; i++) {
        const item = bsEntries[i];
        if (i === bsEntries.length - 1) {
          item.entry.bsAppliedCents += totalBsCents - assignedBs;
        } else {
          const lineBs = convertRefCentsToBsCents(item.refBaseCents, bcvRate);
          const clamped = lineBs > totalBsCents - assignedBs ? totalBsCents - assignedBs : lineBs;
          item.entry.bsAppliedCents += clamped;
          assignedBs += clamped;
        }
      }
    } else if (input.bsCents && input.bsCents > 0n) {
      totalBsCents = input.bsCents;
      const bsApplyError = applyBsAmountToRemainingLines(
        orderedLines.map((l) => stateByLine.get(l.id)!),
        totalBsCents,
        bcvRate
      );
      if (bsApplyError) return { ok: false, error: bsApplyError };
    }
  } else {
    const { cashUsdCents, bsCents, selectedCashLineIds } = input;
    if (cashUsdCents < 0n || bsCents < 0n) {
      return { ok: false, error: "Los montos del pago no pueden ser negativos." };
    }

    totalCashUsdCents = cashUsdCents;
    totalBsCents = bsCents;

    if (cashUsdCents > 0n) {
      const targetOrder =
        selectedCashLineIds && selectedCashLineIds.length > 0
          ? selectedCashLineIds
              .map((id) => stateByLine.get(id))
              .filter((e): e is NonNullable<typeof e> => Boolean(e))
          : orderedLines.map((l) => stateByLine.get(l.id)!);

      let remainingCash = cashUsdCents;
      for (const entry of targetOrder) {
        if (remainingCash <= 0n) break;
        if (entry.remainingRefCents <= 0n) continue;

        const cashNeeded = calculateCashUsdNeededForRemainingRef({
          lineRemainingRefCents: entry.remainingRefCents,
          lineTotalRefCents: entry.line.totalRefCents,
          lineTotalDivisasCents: entry.line.totalDivisasCents,
        });

        if (remainingCash >= cashNeeded) {
          entry.cashUsdAppliedCents += cashNeeded;
          entry.refCanceledByCashCents += entry.remainingRefCents;
          entry.remainingRefCents = 0n;
          remainingCash -= cashNeeded;
        } else {
          const applied = calculateRefCanceledByCashUsd({
            cashUsdCents: remainingCash,
            lineTotalRefCents: entry.line.totalRefCents,
            lineTotalDivisasCents: entry.line.totalDivisasCents,
            lineRemainingRefCents: entry.remainingRefCents,
          });
          entry.cashUsdAppliedCents += remainingCash;
          entry.refCanceledByCashCents += applied.refCanceledCents;
          entry.remainingRefCents = applied.newRemainingRefCents;
          remainingCash = 0n;
        }
      }

      if (remainingCash > 0n) {
        return {
          ok: false,
          error:
            "El monto en efectivo $ supera el saldo pendiente en divisas de las líneas seleccionadas.",
        };
      }
    }

    if (bsCents > 0n) {
      const bsApplyError = applyBsAmountToRemainingLines(
        orderedLines.map((l) => stateByLine.get(l.id)!),
        bsCents,
        bcvRate
      );
      if (bsApplyError) return { ok: false, error: bsApplyError };
    }
  }

  if (totalCashUsdCents <= 0n && totalBsCents <= 0n) {
    return {
      ok: false,
      error: "Debes registrar un monto mayor que 0,00 en efectivo $ o en Bs.",
    };
  }

  const lineApplications: CalculatedLineApplication[] = [];
  let totalRefCanceledByCashCents = 0n;
  let totalRefCanceledByBsCents = 0n;
  let newNotePendingRefCents = 0n;
  let newNotePendingDivisasCents = 0n;

  for (const line of orderedLines) {
    const entry = stateByLine.get(line.id)!;
    totalRefCanceledByCashCents += entry.refCanceledByCashCents;
    totalRefCanceledByBsCents += entry.refCanceledByBsCents;
    newNotePendingRefCents += entry.remainingRefCents;
    newNotePendingDivisasCents += calculateCashUsdNeededForRemainingRef({
      lineRemainingRefCents: entry.remainingRefCents,
      lineTotalRefCents: entry.line.totalRefCents,
      lineTotalDivisasCents: entry.line.totalDivisasCents,
    });

    const totalLineCanceled =
      entry.refCanceledByCashCents + entry.refCanceledByBsCents;
    if (totalLineCanceled > 0n) {
      lineApplications.push({
        deliveryNoteItemId: line.id,
        description: line.description,
        previousPendingRefCents: line.pendingRefCents,
        cashUsdAppliedCents: entry.cashUsdAppliedCents,
        bsAppliedCents: entry.bsAppliedCents,
        usedForaneo: entry.usedForaneo,
        refCanceledByCashCents: entry.refCanceledByCashCents,
        refCanceledByBsCents: entry.refCanceledByBsCents,
        totalRefCanceledCents: totalLineCanceled,
        newPendingRefCents: entry.remainingRefCents,
      });
    }
  }

  const totalRefCanceledCents =
    totalRefCanceledByCashCents + totalRefCanceledByBsCents;

  return {
    ok: true,
    totalCashUsdCents,
    totalBsCents,
    totalRefCanceledByCashCents,
    totalRefCanceledByBsCents,
    totalRefCanceledCents,
    previousNotePendingRefCents,
    newNotePendingRefCents,
    newNotePendingDivisasCents,
    equivalentBsRemainingCents: convertRefCentsToBsCents(
      newNotePendingRefCents,
      bcvRate
    ),
    lineApplications,
  };
}

function applyBsAmountToRemainingLines(
  orderedStates: Array<{
    remainingRefCents: Cents;
    bsAppliedCents: Cents;
    refCanceledByBsCents: Cents;
  }>,
  bsCents: Cents,
  bcvRate: ScaledRate
): string | null {
  const remainingTotalRef = orderedStates.reduce(
    (acc, s) => acc + s.remainingRefCents,
    0n
  );
  if (remainingTotalRef <= 0n) {
    return "No queda saldo pendiente para aplicar el abono en Bs.";
  }

  const exactBsToClear = convertRefCentsToBsCents(remainingTotalRef, bcvRate);
  if (bsCents > exactBsToClear) {
    return "El monto en Bs. supera el saldo pendiente convertido a la tasa del día.";
  }

  // Si cubre exactamente el equivalente en Bs del saldo restante, salda a 0,00 exacto (R16)
  let refToCancel =
    bsCents === exactBsToClear
      ? remainingTotalRef
      : calculateRefCanceledByBs(bsCents, bcvRate);

  if (refToCancel > remainingTotalRef) {
    return "El monto en Bs. supera el saldo pendiente de la nota.";
  }

  const affected: Array<{
    state: (typeof orderedStates)[number];
    refApplied: Cents;
  }> = [];
  let totalRefApplied = 0n;

  for (const state of orderedStates) {
    if (refToCancel <= 0n) break;
    if (state.remainingRefCents <= 0n) continue;

    const applied =
      refToCancel >= state.remainingRefCents
        ? state.remainingRefCents
        : refToCancel;
    state.refCanceledByBsCents += applied;
    state.remainingRefCents -= applied;
    refToCancel -= applied;
    affected.push({ state, refApplied: applied });
    totalRefApplied += applied;
  }

  // Prorratea bsCents entre las líneas afectadas asegurando suma exacta
  if (affected.length > 0 && totalRefApplied > 0n) {
    let assignedBs = 0n;
    for (let i = 0; i < affected.length; i++) {
      const item = affected[i];
      if (i === affected.length - 1) {
        item.state.bsAppliedCents += bsCents - assignedBs;
      } else {
        const share =
          (bsCents * item.refApplied + totalRefApplied / 2n) / totalRefApplied;
        const clamped =
          share > bsCents - assignedBs ? bsCents - assignedBs : share;
        item.state.bsAppliedCents += clamped;
        assignedBs += clamped;
      }
    }
  }

  return null;
}
