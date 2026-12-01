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
  discount?: QuoteDiscountInput | null;
}

export interface CalculatedQuoteLine {
  productId: string;
  quantity: number;
  unitDivisasCents: Cents;
  unitRefCents: Cents;
  baseDivisasCents: Cents;
  baseRefCents: Cents;
  discountDivisasCents: Cents;
  discountRefCents: Cents;
  totalDivisasCents: Cents;
  totalRefCents: Cents;
  discountError?: string;
}

export interface CalculatedQuoteTotals {
  lines: CalculatedQuoteLine[];
  subtotalDivisasCents: Cents;
  subtotalRefCents: Cents;
  globalDiscountDivisasCents: Cents;
  globalDiscountRefCents: Cents;
  totalDivisasCents: Cents;
  totalRefCents: Cents;
  totalBsCents: Cents;
  rateScaled: ScaledRate | null;
  isValidTotal: boolean;
  discountError?: string;
}

// R9 / S5 / R16: Aplica descuento (% o monto $ ref.) proporcionalmente a ambos precios
function computeDiscountForPair(
  baseRefCents: Cents,
  baseDivisasCents: Cents,
  discount?: QuoteDiscountInput | null
): {
  discountRefCents: Cents;
  discountDivisasCents: Cents;
  totalRefCents: Cents;
  totalDivisasCents: Cents;
  error?: string;
} {
  if (!discount || baseRefCents <= 0n) {
    return {
      discountRefCents: 0n,
      discountDivisasCents: 0n,
      totalRefCents: baseRefCents,
      totalDivisasCents: baseDivisasCents,
    };
  }

  const check = validateDiscountInput(discount, baseRefCents);
  if (!check.ok) {
    return {
      discountRefCents: 0n,
      discountDivisasCents: 0n,
      totalRefCents: baseRefCents,
      totalDivisasCents: baseDivisasCents,
      error: check.error,
    };
  }

  if (discount.type === "PERCENTAGE") {
    const refApplied = applyPercentageDiscount(baseRefCents, check.normalizedValue);
    const divApplied = applyPercentageDiscount(baseDivisasCents, check.normalizedValue);
    return {
      discountRefCents: refApplied.discountCents,
      discountDivisasCents: divApplied.discountCents,
      totalRefCents: refApplied.totalCents,
      totalDivisasCents: divApplied.totalCents,
    };
  }

  // FIXED_AMOUNT: definido en $ referenciales y trasladado al Precio Divisas con el mismo factor (S5)
  const discountRefCents = parseCents(check.normalizedValue);
  let discountDivisasCents = roundHalfUp(
    discountRefCents * baseDivisasCents,
    baseRefCents,
    0
  );
  if (discountDivisasCents > baseDivisasCents) {
    discountDivisasCents = baseDivisasCents;
  }

  return {
    discountRefCents,
    discountDivisasCents,
    totalRefCents: baseRefCents - discountRefCents,
    totalDivisasCents: baseDivisasCents - discountDivisasCents,
  };
}

// R3 / R9 / R16: Calcula totales dobles (Efectivo $ y Bs Referencial) incluyendo descuentos por línea y global
export function calculateQuoteTotals(
  lines: QuoteCalculationLineInput[],
  bcvRateValue?: string | number | null,
  globalDiscount?: QuoteDiscountInput | null
): CalculatedQuoteTotals {
  let firstError: string | undefined;

  const calculatedLines: CalculatedQuoteLine[] = lines.map((line) => {
    const unitDivisasCents = parseCents(line.priceDivisas);
    const unitRefCents = parseCents(line.priceReferencial);
    const baseDivisasCents = calculateLineTotal(line.quantity, unitDivisasCents);
    const baseRefCents = calculateLineTotal(line.quantity, unitRefCents);

    const discounted = computeDiscountForPair(
      baseRefCents,
      baseDivisasCents,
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
      baseDivisasCents,
      baseRefCents,
      discountDivisasCents: discounted.discountDivisasCents,
      discountRefCents: discounted.discountRefCents,
      totalDivisasCents: discounted.totalDivisasCents,
      totalRefCents: discounted.totalRefCents,
      discountError: discounted.error,
    };
  });

  const subtotalDivisasCents = calculatedLines.reduce(
    (acc, item) => acc + item.totalDivisasCents,
    0n
  );
  const subtotalRefCents = calculatedLines.reduce(
    (acc, item) => acc + item.totalRefCents,
    0n
  );
  const originalSubtotalDivisasCents = calculatedLines.reduce(
    (acc, item) => acc + item.baseDivisasCents,
    0n
  );
  const originalSubtotalRefCents = calculatedLines.reduce(
    (acc, item) => acc + item.baseRefCents,
    0n
  );

  const globalApplied = computeDiscountForPair(
    subtotalRefCents,
    subtotalDivisasCents,
    globalDiscount
  );

  if (globalApplied.error && !firstError) {
    firstError = globalApplied.error;
  }

  const totalDivisasCents = globalApplied.totalDivisasCents;
  const totalRefCents = globalApplied.totalRefCents;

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
      "El total de la cotización debe ser mayor que 0,00, salvo cuando un descuento válido cubre la totalidad del subtotal (R18).";
  }

  let rateScaled: ScaledRate | null = null;
  let totalBsCents: Cents = 0n;

  if (bcvRateValue !== null && bcvRateValue !== undefined && String(bcvRateValue).trim() !== "") {
    const parsedRate = parseRate(bcvRateValue);
    if (parsedRate > 0n) {
      rateScaled = parsedRate;
      // R16.4: Monto en Bs = redondear(total referencial * tasa) una sola vez sobre el total
      totalBsCents =
        totalRefCents > 0n ? convertRefCentsToBsCents(totalRefCents, parsedRate) : 0n;
    }
  }

  return {
    lines: calculatedLines,
    subtotalDivisasCents,
    subtotalRefCents,
    globalDiscountDivisasCents: globalApplied.discountDivisasCents,
    globalDiscountRefCents: globalApplied.discountRefCents,
    totalDivisasCents,
    totalRefCents,
    totalBsCents,
    rateScaled,
    isValidTotal,
    discountError: firstError,
  };
}
