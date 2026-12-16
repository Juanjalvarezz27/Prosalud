import { centsToDecimalString, parseCents } from "../money.ts";

const MAX_COST_CENTS = 99_999_999_999n;
const MAX_PERCENT_CENTS = 100_000n; // 1000.00%

export interface CostStructureFields {
  costUsd: string | null;
  marginDivisasPct: string | null;
  refGapPct: string | null;
  foraneoGapPct: string | null;
}

export interface CalculatedCostPrices {
  priceDivisas: string | null;
  priceReferencial: string | null;
  priceReferencialForaneo: string | null;
}

export type CostValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

// Valida un costo unitario opcional en USD (> 0 si está presente)
export function parseOptionalCostUsd(
  raw: unknown,
  fieldLabel = "Costo ($)"
): CostValidationResult<string | null> {
  if (raw === null || raw === undefined) {
    return { ok: true, data: null };
  }
  const text = typeof raw === "number" ? String(raw) : String(raw).trim();
  if (!text) {
    return { ok: true, data: null };
  }
  const cleaned = text.replace(/^\$\s*/, "");
  try {
    const cents = parseCents(cleaned);
    if (cents <= 0n) {
      return { ok: false, error: `${fieldLabel} debe ser mayor a cero.` };
    }
    if (cents > MAX_COST_CENTS) {
      return { ok: false, error: `${fieldLabel} excede el monto máximo permitido.` };
    }
    return { ok: true, data: centsToDecimalString(cents) };
  } catch {
    return {
      ok: false,
      error: `${fieldLabel} debe ser un monto válido con máximo 2 decimales.`,
    };
  }
}

// Valida un porcentaje opcional (0% a 1000%, hasta 2 decimales)
export function parseOptionalPercent(
  raw: unknown,
  fieldLabel: string
): CostValidationResult<string | null> {
  if (raw === null || raw === undefined) {
    return { ok: true, data: null };
  }
  const text = typeof raw === "number" ? String(raw) : String(raw).trim();
  if (!text) {
    return { ok: true, data: null };
  }
  const cleaned = text.replace(/\s*%$/, "");
  try {
    const pctCents = parseCents(cleaned);
    if (pctCents < 0n) {
      return { ok: false, error: `${fieldLabel} no puede ser negativo.` };
    }
    if (pctCents > MAX_PERCENT_CENTS) {
      return { ok: false, error: `${fieldLabel} no puede superar 1000%.` };
    }
    return { ok: true, data: centsToDecimalString(pctCents) };
  } catch {
    return {
      ok: false,
      error: `${fieldLabel} debe ser un porcentaje válido con máximo 2 decimales.`,
    };
  }
}

// Aplica markup clásico exacto en BigInt: base * (1 + pct / 100) con redondeo half-up
export function applyMarkupCents(baseCents: bigint, percentCents: bigint): bigint {
  const scaled = baseCents * (10_000n + percentCents);
  return (scaled + 5_000n) / 10_000n;
}

// Calcula PVP Divisas, Referencial y Foráneo aplicando cada % sobre el costo base
export function calculatePricesFromCost(
  fields: CostStructureFields
): CalculatedCostPrices {
  if (!fields.costUsd) {
    return {
      priceDivisas: null,
      priceReferencial: null,
      priceReferencialForaneo: null,
    };
  }

  let costCents: bigint;
  try {
    costCents = parseCents(fields.costUsd);
  } catch {
    return {
      priceDivisas: null,
      priceReferencial: null,
      priceReferencialForaneo: null,
    };
  }

  if (costCents <= 0n) {
    return {
      priceDivisas: null,
      priceReferencial: null,
      priceReferencialForaneo: null,
    };
  }

  const computeTier = (pctStr: string | null): string | null => {
    if (pctStr === null) return null;
    try {
      const pctCents = parseCents(pctStr);
      if (pctCents < 0n) return null;
      return centsToDecimalString(applyMarkupCents(costCents, pctCents));
    } catch {
      return null;
    }
  };

  return {
    priceDivisas: computeTier(fields.marginDivisasPct),
    priceReferencial: computeTier(fields.refGapPct),
    priceReferencialForaneo: computeTier(fields.foraneoGapPct),
  };
}

// Valida el bloque completo de estructura de costos de un producto
export function validateCostStructureInput(input: {
  costUsd?: unknown;
  marginDivisasPct?: unknown;
  refGapPct?: unknown;
  foraneoGapPct?: unknown;
}): CostValidationResult<CostStructureFields> {
  const costRes = parseOptionalCostUsd(input.costUsd, "Costo ($)");
  if (!costRes.ok) return costRes;

  const marginRes = parseOptionalPercent(input.marginDivisasPct, "% Ganancia");
  if (!marginRes.ok) return marginRes;

  const refGapRes = parseOptionalPercent(input.refGapPct, "% Brecha Ref.");
  if (!refGapRes.ok) return refGapRes;

  const foraneoGapRes = parseOptionalPercent(
    input.foraneoGapPct,
    "% Brecha Foráneo"
  );
  if (!foraneoGapRes.ok) return foraneoGapRes;

  return {
    ok: true,
    data: {
      costUsd: costRes.data,
      marginDivisasPct: marginRes.data,
      refGapPct: refGapRes.data,
      foraneoGapPct: foraneoGapRes.data,
    },
  };
}
