import { formatUsd } from "../format.ts";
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

function formatPriceForAudit(value: string | null): string {
  if (!value) return "Sin precio";
  return formatUsd(parseCents(value));
}

// Compara precios anteriores y nuevos al centavo para auditar solo cambios reales (R14 / 3.5 / 3.9)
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

// Genera detalle legible en español para el registro de auditoría de cambio de precio
export function buildPriceAuditDetail(
  description: string,
  diff: PriceChangeComparison
): string {
  const parts: string[] = [];
  if (diff.divisasChanged) {
    parts.push(
      `Divisas ${formatPriceForAudit(diff.previousDivisas)} → ${formatPriceForAudit(diff.nextDivisas)}`
    );
  }
  if (diff.referencialChanged) {
    parts.push(
      `Referencial ${formatPriceForAudit(diff.previousReferencial)} → ${formatPriceForAudit(diff.nextReferencial)}`
    );
  }
  return `Actualizó precio de "${description}": ${parts.join(" | ")}.`;
}
