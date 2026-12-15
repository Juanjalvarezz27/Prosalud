import {
  calculateCashUsdNeededForRemainingRef,
  parseCents,
  roundHalfUp,
  type Cents,
} from "../money.ts";
import type { CalculatedQuoteTotals } from "../quotes/totals.ts";

export interface DeliveryNoteLineAllocation {
  productId: string;
  netRefCents: Cents;
  netDivisasCents: Cents;
  netForaneoCents: Cents | null;
  pendingRefCents: Cents;
}

// Prorratea un descuento total en centavos entre líneas positivas garantizando suma exacta (Hamilton)
function distributeAmountProportionally(
  weights: Cents[],
  amountToDistribute: Cents
): Cents[] {
  const allocations = weights.map(() => 0n);
  if (amountToDistribute <= 0n) return allocations;

  const totalWeight = weights.reduce((acc, w) => acc + (w > 0n ? w : 0n), 0n);
  if (totalWeight <= 0n) return allocations;

  const remainders: Array<{ index: number; remainder: bigint }> = [];
  let assigned = 0n;

  for (let i = 0; i < weights.length; i++) {
    const weight = weights[i];
    if (weight <= 0n) continue;

    const numerator = amountToDistribute * weight;
    let share = numerator / totalWeight;
    if (share > weight) share = weight;

    allocations[i] = share;
    assigned += share;
    remainders.push({ index: i, remainder: numerator % totalWeight });
  }

  let left = amountToDistribute - assigned;
  remainders.sort((a, b) => {
    if (a.remainder === b.remainder) return a.index - b.index;
    return a.remainder > b.remainder ? -1 : 1;
  });

  for (const entry of remainders) {
    if (left <= 0n) break;
    if (allocations[entry.index] < weights[entry.index]) {
      allocations[entry.index] += 1n;
      left -= 1n;
    }
  }

  return allocations;
}

// Calcula los totales netos y el saldo referencial inicial de cada línea (6.1 / R7)
export function computeDeliveryNoteLineAllocations(
  totals: CalculatedQuoteTotals
): DeliveryNoteLineAllocation[] {
  const refWeights = totals.lines.map((line) => line.totalRefCents);
  const divWeights = totals.lines.map((line) => line.totalDivisasCents);

  const globalRefDiscounts = distributeAmountProportionally(
    refWeights,
    totals.globalDiscountRefCents
  );
  const globalDivDiscounts = distributeAmountProportionally(
    divWeights,
    totals.globalDiscountDivisasCents
  );

  const globalForaneoDiscounts =
    totals.hasCompleteForaneo && totals.globalDiscountForaneoCents !== null
      ? distributeAmountProportionally(
          totals.lines.map((line) => line.totalForaneoCents ?? 0n),
          totals.globalDiscountForaneoCents
        )
      : null;

  return totals.lines.map((line, index) => {
    const netRefCents = line.totalRefCents - globalRefDiscounts[index];
    const netDivisasCents = line.totalDivisasCents - globalDivDiscounts[index];

    let netForaneoCents: Cents | null = null;
    if (line.totalForaneoCents !== null) {
      if (globalForaneoDiscounts) {
        netForaneoCents = line.totalForaneoCents - globalForaneoDiscounts[index];
      } else if (totals.globalDiscountRefCents > 0n && totals.subtotalRefCents > 0n) {
        let df = roundHalfUp(
          line.totalForaneoCents * totals.globalDiscountRefCents,
          totals.subtotalRefCents,
          0
        );
        if (df > line.totalForaneoCents) df = line.totalForaneoCents;
        netForaneoCents = line.totalForaneoCents - df;
      } else {
        netForaneoCents = line.totalForaneoCents;
      }
    }

    return {
      productId: line.productId,
      netRefCents,
      netDivisasCents,
      netForaneoCents,
      pendingRefCents: netRefCents,
    };
  });
}

export interface PendingBalanceItemInput {
  totalRef: string | number | { toString(): string };
  totalDivisas: string | number | { toString(): string };
  pendingRefBalance: string | number | { toString(): string };
}

// Suma exacta línea por línea del saldo equivalente en efectivo $ (sin factor promedio, 5.6 / R16)
export function sumPendingDivisasCents(items: PendingBalanceItemInput[]): Cents {
  return items.reduce((acc, item) => {
    const pendingRefCents = parseCents(item.pendingRefBalance.toString());
    if (pendingRefCents <= 0n) return acc;
    return (
      acc +
      calculateCashUsdNeededForRemainingRef({
        lineRemainingRefCents: pendingRefCents,
        lineTotalRefCents: parseCents(item.totalRef.toString()),
        lineTotalDivisasCents: parseCents(item.totalDivisas.toString()),
      })
    );
  }, 0n);
}

export function sumPendingDivisasNumber(items: PendingBalanceItemInput[]): number {
  return Number(sumPendingDivisasCents(items)) / 100;
}
