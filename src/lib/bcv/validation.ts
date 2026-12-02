// Validaciones de tasa BCV según R18 (umbral de variación del 35%)

import { parseIsoDateString } from "../dates.ts";
import { getTargetBcvEffectiveDate } from "./dates.ts";

export const MAX_BCV_VARIATION_RATIO = 0.35; // 35%

export interface BcvVariationCheck {
  exceedsThreshold: boolean;
  variationRatio: number;
  variationPercent: number;
  previousValue: string | null;
}

// Evalúa la variación porcentual de una nueva tasa respecto a la última válida
export function checkBcvVariation(
  newValue: string | number,
  previousValue: string | number | null | undefined,
  maxRatio: number = MAX_BCV_VARIATION_RATIO
): BcvVariationCheck {
  const nextNum = Number(String(newValue).replace(",", "."));
  if (!Number.isFinite(nextNum) || nextNum <= 0) {
    throw new RangeError("La nueva tasa BCV debe ser mayor que cero.");
  }

  if (previousValue === null || previousValue === undefined) {
    return {
      exceedsThreshold: false,
      variationRatio: 0,
      variationPercent: 0,
      previousValue: null,
    };
  }

  const prevNum = Number(String(previousValue).replace(",", "."));
  if (!Number.isFinite(prevNum) || prevNum <= 0) {
    return {
      exceedsThreshold: false,
      variationRatio: 0,
      variationPercent: 0,
      previousValue: null,
    };
  }

  const variationRatio = Math.abs(nextNum - prevNum) / prevNum;
  const variationPercent = Number((variationRatio * 100).toFixed(2));

  return {
    exceedsThreshold: variationRatio > maxRatio,
    variationRatio,
    variationPercent,
    previousValue: String(previousValue),
  };
}

export type ManualBcvValidationResult =
  | {
      ok: true;
      data: {
        value: string;
        effectiveDate: string;
        confirmLargeVariation: boolean;
      };
    }
  | { ok: false; error: string; field: "value" | "effectiveDate" };

// Valida la entrada manual de tasa BCV por el administrador (R18)
export function validateManualBcvInput(
  body: Record<string, unknown>,
  now: Date = new Date()
): ManualBcvValidationResult {
  const rawValue = body.value;
  if (typeof rawValue !== "number" && typeof rawValue !== "string") {
    return {
      ok: false,
      error: "El campo tasa BCV es obligatorio y debe ser numérico.",
      field: "value",
    };
  }

  const normalized = String(rawValue).trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(normalized)) {
    return {
      ok: false,
      error: "La tasa BCV debe ser un número positivo válido.",
      field: "value",
    };
  }

  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0 || num >= 10_000_000_000) {
    return {
      ok: false,
      error: "La tasa BCV debe ser mayor que cero y menor a 10.000.000.000.",
      field: "value",
    };
  }

  const decimals = normalized.includes(".") ? normalized.split(".")[1].length : 0;
  if (decimals > 8) {
    return {
      ok: false,
      error: "La tasa BCV admite máximo 8 decimales.",
      field: "value",
    };
  }

  let effectiveDate = getTargetBcvEffectiveDate(now);
  if (typeof body.effectiveDate === "string" && body.effectiveDate.trim()) {
    try {
      parseIsoDateString(body.effectiveDate.trim());
      effectiveDate = body.effectiveDate.trim();
    } catch {
      return {
        ok: false,
        error: "La fecha de vigencia debe tener formato YYYY-MM-DD válido.",
        field: "effectiveDate",
      };
    }
  }

  return {
    ok: true,
    data: {
      value: normalized,
      effectiveDate,
      confirmLargeVariation: body.confirmLargeVariation === true,
    },
  };
}
