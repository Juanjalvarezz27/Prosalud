import { convertRefCentsToBsCents, parseCents, parseRate } from "../money.ts";
import { formatBs, formatUsd } from "../format.ts";

export interface ProductBsEquivalent {
  divisasFormatted: string | null;
  referencialFormatted: string | null;
  referencialBsFormatted: string | null;
  referencialBsCents: string | null;
}

// Calcula el detalle monetario del producto al centavo con tasa BCV vigente (3.3 / R16)
export function computeProductPriceSummary(params: {
  priceDivisas: string | null;
  priceReferencial: string | null;
  bcvRateValue: string | null;
}): ProductBsEquivalent {
  const divisasCents = params.priceDivisas ? parseCents(params.priceDivisas) : null;
  const refCents = params.priceReferencial ? parseCents(params.priceReferencial) : null;

  let referencialBsCents: bigint | null = null;
  if (refCents !== null && params.bcvRateValue) {
    const rate = parseRate(params.bcvRateValue);
    if (rate > 0n) {
      referencialBsCents = convertRefCentsToBsCents(refCents, rate);
    }
  }

  return {
    divisasFormatted: divisasCents !== null ? formatUsd(divisasCents) : null,
    referencialFormatted: refCents !== null ? formatUsd(refCents) : null,
    referencialBsFormatted:
      referencialBsCents !== null ? formatBs(referencialBsCents) : null,
    referencialBsCents:
      referencialBsCents !== null ? referencialBsCents.toString() : null,
  };
}
