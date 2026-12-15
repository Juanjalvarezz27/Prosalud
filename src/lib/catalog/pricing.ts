import { convertRefCentsToBsCents, parseCents, parseRate } from "../money.ts";
import { formatBs, formatUsd } from "../format.ts";

export interface ProductBsEquivalent {
  divisasFormatted: string | null;
  referencialFormatted: string | null;
  referencialBsFormatted: string | null;
  referencialBsCents: string | null;
  referencialForaneoFormatted: string | null;
  referencialForaneoBsFormatted: string | null;
  referencialForaneoBsCents: string | null;
}

// Calcula el detalle monetario del producto al centavo con tasa BCV vigente (3.3 / R16)
export function computeProductPriceSummary(params: {
  priceDivisas: string | null;
  priceReferencial: string | null;
  priceReferencialForaneo?: string | null;
  bcvRateValue: string | null;
}): ProductBsEquivalent {
  const divisasCents = params.priceDivisas ? parseCents(params.priceDivisas) : null;
  const refCents = params.priceReferencial ? parseCents(params.priceReferencial) : null;
  const foraneoCents = params.priceReferencialForaneo
    ? parseCents(params.priceReferencialForaneo)
    : null;

  let referencialBsCents: bigint | null = null;
  let referencialForaneoBsCents: bigint | null = null;
  if (params.bcvRateValue) {
    const rate = parseRate(params.bcvRateValue);
    if (rate > 0n) {
      if (refCents !== null) {
        referencialBsCents = convertRefCentsToBsCents(refCents, rate);
      }
      if (foraneoCents !== null) {
        referencialForaneoBsCents = convertRefCentsToBsCents(foraneoCents, rate);
      }
    }
  }

  return {
    divisasFormatted: divisasCents !== null ? formatUsd(divisasCents) : null,
    referencialFormatted: refCents !== null ? formatUsd(refCents) : null,
    referencialBsFormatted:
      referencialBsCents !== null ? formatBs(referencialBsCents) : null,
    referencialBsCents:
      referencialBsCents !== null ? referencialBsCents.toString() : null,
    referencialForaneoFormatted:
      foraneoCents !== null ? formatUsd(foraneoCents) : null,
    referencialForaneoBsFormatted:
      referencialForaneoBsCents !== null
        ? formatBs(referencialForaneoBsCents)
        : null,
    referencialForaneoBsCents:
      referencialForaneoBsCents !== null
        ? referencialForaneoBsCents.toString()
        : null,
  };
}
