import {
  applyPercentageDiscount,
  calculateLineTotal,
  convertRefCentsToBsCents,
  parseCents,
  parseRate,
  roundHalfUp,
  type Cents,
  type ScaledRate,
} from "../money.ts";
import { validateDiscountInput, type QuoteDiscountInput } from "./validation.ts";

export interface QuoteCalculationLineInput {
  productId: string;
  quantity: number;
  priceDivisas: string | number;
  priceReferencial: string | number;
  priceReferencialForaneo?: string | number | null;
  discount?: QuoteDiscountInput | null;
}

export interface CalculatedQuoteLine {
  productId: string;
  quantity: number;
  unitDivisasCents: Cents;
  unitRefCents: Cents;
  unitForaneoCents: Cents | null;
  baseDivisasCents: Cents;
  baseRefCents: Cents;
  baseForaneoCents: Cents | null;
  discountDivisasCents: Cents;
  discountRefCents: Cents;
  discountForaneoCents: Cents | null;
  totalDivisasCents: Cents;
  totalRefCents: Cents;
  totalForaneoCents: Cents | null;
  discountError?: string;
}

export interface CalculatedQuoteTotals {
  lines: CalculatedQuoteLine[];
  subtotalDivisasCents: Cents;
  subtotalRefCents: Cents;
  subtotalForaneoCents: Cents | null;
  globalDiscountDivisasCents: Cents;
  globalDiscountRefCents: Cents;
  globalDiscountForaneoCents: Cents | null;
  totalDivisasCents: Cents;
  totalRefCents: Cents;
  totalForaneoCents: Cents | null;
  totalBsCents: Cents;
  totalBsForaneoCents: Cents | null;
  hasCompleteForaneo: boolean;
  missingForaneoCount: number;
  rateScaled: ScaledRate | null;
  isValidTotal: boolean;
  discountError?: string;
}

// R9 / S5 / R16: Aplica descuento (% o monto $ ref.) proporcionalmente a los precios de la línea o documento
function computeDiscountForTuple(
  baseRefCents: Cents,
  baseDivisasCents: Cents,
  baseForaneoCents: Cents | null,
  discount?: QuoteDiscountInput | null
): {
  discountRefCents: Cents;
  discountDivisasCents: Cents;
  discountForaneoCents: Cents | null;
  totalRefCents: Cents;
  totalDivisasCents: Cents;
  totalForaneoCents: Cents | null;
  error?: string;
} {
  if (!discount || baseRefCents <= 0n) {
    return {
      discountRefCents: 0n,
      discountDivisasCents: 0n,
      discountForaneoCents: baseForaneoCents !== null ? 0n : null,
      totalRefCents: baseRefCents,
      totalDivisasCents: baseDivisasCents,
      totalForaneoCents: baseForaneoCents,
    };
  }

  const check = validateDiscountInput(discount, baseRefCents);
  if (!check.ok) {
    return {
      discountRefCents: 0n,
      discountDivisasCents: 0n,
      discountForaneoCents: baseForaneoCents !== null ? 0n : null,
      totalRefCents: baseRefCents,
      totalDivisasCents: baseDivisasCents,
      totalForaneoCents: baseForaneoCents,
      error: check.error,
    };
  }

  if (discount.type === "PERCENTAGE") {
    const refApplied = applyPercentageDiscount(baseRefCents, check.normalizedValue);
    const divApplied = applyPercentageDiscount(baseDivisasCents, check.normalizedValue);
    const foraneoApplied =
      baseForaneoCents !== null
        ? applyPercentageDiscount(baseForaneoCents, check.normalizedValue)
        : null;
    return {
      discountRefCents: refApplied.discountCents,
      discountDivisasCents: divApplied.discountCents,
      discountForaneoCents: foraneoApplied ? foraneoApplied.discountCents : null,
      totalRefCents: refApplied.totalCents,
      totalDivisasCents: divApplied.totalCents,
      totalForaneoCents: foraneoApplied ? foraneoApplied.totalCents : null,
    };
  }

  // FIXED_AMOUNT: definido en $ referenciales y trasladado proporcionalmente a Divisas y Foráneo (S5)
  const discountRefCents = parseCents(check.normalizedValue);
  let discountDivisasCents = roundHalfUp(
    discountRefCents * baseDivisasCents,
    baseRefCents,
    0
  );
  if (discountDivisasCents > baseDivisasCents) {
    discountDivisasCents = baseDivisasCents;
  }

  let discountForaneoCents: Cents | null = null;
  let totalForaneoCents: Cents | null = null;
  if (baseForaneoCents !== null) {
    let df = roundHalfUp(discountRefCents * baseForaneoCents, baseRefCents, 0);
    if (df > baseForaneoCents) df = baseForaneoCents;
    discountForaneoCents = df;
    totalForaneoCents = baseForaneoCents - df;
  }

  return {
    discountRefCents,
    discountDivisasCents,
    discountForaneoCents,
    totalRefCents: baseRefCents - discountRefCents,
    totalDivisasCents: baseDivisasCents - discountDivisasCents,
    totalForaneoCents,
  };
}

// R3 / R9 / R16: Calcula totales (Efectivo $, Bs Referencial y Bs Foráneo) con descuentos por línea y global
export function calculateQuoteTotals(
  lines: QuoteCalculationLineInput[],
  bcvRateValue?: string | number | null,
  globalDiscount?: QuoteDiscountInput | null
): CalculatedQuoteTotals {
  let firstError: string | undefined;

  const calculatedLines: CalculatedQuoteLine[] = lines.map((line) => {
    const unitDivisasCents = parseCents(line.priceDivisas);
    const unitRefCents = parseCents(line.priceReferencial);
    const rawForaneo = line.priceReferencialForaneo;
    const hasForaneo =
      rawForaneo !== null &&
      rawForaneo !== undefined &&
      String(rawForaneo).trim() !== "";
    const unitForaneoCents = hasForaneo ? parseCents(rawForaneo) : null;

    const baseDivisasCents = calculateLineTotal(line.quantity, unitDivisasCents);
    const baseRefCents = calculateLineTotal(line.quantity, unitRefCents);
    const baseForaneoCents =
      unitForaneoCents !== null
        ? calculateLineTotal(line.quantity, unitForaneoCents)
        : null;

    const discounted = computeDiscountForTuple(
      baseRefCents,
      baseDivisasCents,
      baseForaneoCents,
      line.discount
    );

    if (discounted.error && !firstError) {
      firstError = discounted.error;
    }

    return {
      productId: line.productId,
      quantity: line.quantity,
      unitDivisasCents,
      unitRefCents,
      unitForaneoCents,
      baseDivisasCents,
      baseRefCents,
      baseForaneoCents,
      discountDivisasCents: discounted.discountDivisasCents,
      discountRefCents: discounted.discountRefCents,
      discountForaneoCents: discounted.discountForaneoCents,
      totalDivisasCents: discounted.totalDivisasCents,
      totalRefCents: discounted.totalRefCents,
      totalForaneoCents: discounted.totalForaneoCents,
      discountError: discounted.error,
    };
  });

  const missingForaneoCount = calculatedLines.filter(
    (item) => item.totalForaneoCents === null
  ).length;
  const hasCompleteForaneo =
    calculatedLines.length > 0 && missingForaneoCount === 0;

  const subtotalDivisasCents = calculatedLines.reduce(
    (acc, item) => acc + item.totalDivisasCents,
    0n
  );
  const subtotalRefCents = calculatedLines.reduce(
    (acc, item) => acc + item.totalRefCents,
    0n
  );
  const subtotalForaneoCents = hasCompleteForaneo
    ? calculatedLines.reduce((acc, item) => acc + (item.totalForaneoCents ?? 0n), 0n)
    : null;

  const originalSubtotalDivisasCents = calculatedLines.reduce(
    (acc, item) => acc + item.baseDivisasCents,
    0n
  );
  const originalSubtotalRefCents = calculatedLines.reduce(
    (acc, item) => acc + item.baseRefCents,
    0n
  );

  const globalApplied = computeDiscountForTuple(
    subtotalRefCents,
    subtotalDivisasCents,
    subtotalForaneoCents,
    globalDiscount
  );

  if (globalApplied.error && !firstError) {
    firstError = globalApplied.error;
  }

  const totalDivisasCents = globalApplied.totalDivisasCents;
  const totalRefCents = globalApplied.totalRefCents;
  const totalForaneoCents = globalApplied.totalForaneoCents;

  const hasLines = calculatedLines.length > 0;
  const isFullyDiscounted =
    originalSubtotalRefCents > 0n &&
    originalSubtotalDivisasCents > 0n &&
    totalRefCents === 0n &&
    totalDivisasCents === 0n;
  const isValidTotal =
    !hasLines ||
    (!firstError &&
      (isFullyDiscounted ||
        (totalRefCents > 0n && totalDivisasCents > 0n)));

  if (
    hasLines &&
    !isFullyDiscounted &&
    (totalRefCents <= 0n || totalDivisasCents <= 0n) &&
    !firstError
  ) {
    firstError =
      "El total de la cotización debe ser mayor que 0,00, salvo cuando un descuento válido cubre la totalidad del subtotal.";
  }

  let rateScaled: ScaledRate | null = null;
  let totalBsCents: Cents = 0n;
  let totalBsForaneoCents: Cents | null = totalForaneoCents !== null ? 0n : null;

  if (bcvRateValue !== null && bcvRateValue !== undefined && String(bcvRateValue).trim() !== "") {
    const parsedRate = parseRate(bcvRateValue);
    if (parsedRate > 0n) {
      rateScaled = parsedRate;
      // R16.4: Monto en Bs = redondear(total referencial * tasa) una sola vez sobre el total
      totalBsCents =
        totalRefCents > 0n ? convertRefCentsToBsCents(totalRefCents, parsedRate) : 0n;
      if (totalForaneoCents !== null) {
        totalBsForaneoCents =
          totalForaneoCents > 0n
            ? convertRefCentsToBsCents(totalForaneoCents, parsedRate)
            : 0n;
      }
    }
  }

  return {
    lines: calculatedLines,
    subtotalDivisasCents,
    subtotalRefCents,
    subtotalForaneoCents,
    globalDiscountDivisasCents: globalApplied.discountDivisasCents,
    globalDiscountRefCents: globalApplied.discountRefCents,
    globalDiscountForaneoCents: globalApplied.discountForaneoCents,
    totalDivisasCents,
    totalRefCents,
    totalForaneoCents,
    totalBsCents,
    totalBsForaneoCents,
    hasCompleteForaneo,
    missingForaneoCount,
    rateScaled,
    isValidTotal,
    discountError: firstError,
  };
}
