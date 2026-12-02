import { parseCents } from "../money.ts";

export interface PriceChangeComparison {
  divisasChanged: boolean;
  referencialChanged: boolean;
  anyChanged: boolean;
  previousDivisas: string | null;
  nextDivisas: string | null;
  previousReferencial: string | null;
  nextReferencial: string | null;
}

function normalizeDecimalOrNull(value: string | null | undefined): string | null {
  if (value === null || value === undefined || value.trim() === "") {
    return null;
  }
  const cents = parseCents(value);
  const abs = cents < 0n ? -cents : cents;
  const intPart = abs / 100n;
  const fracPart = (abs % 100n).toString().padStart(2, "0");
  return `${cents < 0n ? "-" : ""}${intPart}.${fracPart}`;
}

// Compara precios anteriores y nuevos al centavo para detectar cambios reales (3.5 / 3.9)
export function compareProductPrices(params: {
  previousDivisas: string | null;
  nextDivisas: string | null;
  previousReferencial: string | null;
  nextReferencial: string | null;
}): PriceChangeComparison {
  const previousDivisas = normalizeDecimalOrNull(params.previousDivisas);
  const nextDivisas = normalizeDecimalOrNull(params.nextDivisas);
  const previousReferencial = normalizeDecimalOrNull(params.previousReferencial);
  const nextReferencial = normalizeDecimalOrNull(params.nextReferencial);

  const divisasChanged = previousDivisas !== nextDivisas;
  const referencialChanged = previousReferencial !== nextReferencial;

  return {
    divisasChanged,
    referencialChanged,
    anyChanged: divisasChanged || referencialChanged,
    previousDivisas,
    nextDivisas,
    previousReferencial,
    nextReferencial,
  };
}
