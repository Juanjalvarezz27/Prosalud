import { centsToDecimalString, parseCents } from "../money.ts";
import {
  validateCostStructureInput,
  type CostStructureFields,
} from "./cost-structure.ts";
import {
  cleanCatalogText,
  computePriceStatus,
  normalizeCatalogKey,
  type CatalogPriceStatus,
} from "./normalize.ts";

const MAX_PRICE_CENTS = 99_999_999_999n; // 999,999,999.99

export interface ValidatedCategoryInput {
  name: string;
  normalizedName: string;
}

export interface ValidatedProductInput extends CostStructureFields {
  description: string;
  normalizedDescription: string;
  priceDivisas: string | null;
  priceReferencial: string | null;
  priceReferencialForaneo: string | null;
  priceStatus: CatalogPriceStatus;
}

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

// Valida un precio opcional en USD/Referencial; vacío retorna null, <= 0 es inválido
export function parseOptionalProductPrice(
  raw: unknown,
  fieldLabel: string
): ValidationResult<string | null> {
  if (raw === null || raw === undefined) {
    return { ok: true, data: null };
  }

  const text = typeof raw === "number" ? String(raw) : String(raw).trim();
  if (!text) {
    return { ok: true, data: null };
  }

  // Permite prefijo opcional "$" en entradas de texto o Excel
  const cleaned = text.replace(/^\$\s*/, "");

  try {
    const cents = parseCents(cleaned);
    if (cents <= 0n) {
      return { ok: false, error: `${fieldLabel} debe ser mayor a cero.` };
    }
    if (cents > MAX_PRICE_CENTS) {
      return { ok: false, error: `${fieldLabel} excede el monto máximo permitido.` };
    }
    return { ok: true, data: centsToDecimalString(cents) };
  } catch {
    return {
      ok: false,
      error: `${fieldLabel} debe ser un monto numérico válido con máximo 2 decimales.`,
    };
  }
}

export function validateCategoryInput(input: {
  name: unknown;
}): ValidationResult<ValidatedCategoryInput> {
  const rawName = typeof input.name === "string" ? input.name : "";
  const name = cleanCatalogText(rawName);

  if (name.length < 2 || name.length > 120) {
    return {
      ok: false,
      error: "El nombre de la categoría debe tener entre 2 y 120 caracteres.",
    };
  }

  return {
    ok: true,
    data: {
      name,
      normalizedName: normalizeCatalogKey(name),
    },
  };
}

export function validateProductInput(input: {
  description: unknown;
  priceDivisas?: unknown;
  priceReferencial?: unknown;
  priceReferencialForaneo?: unknown;
  costUsd?: unknown;
  marginDivisasPct?: unknown;
  refGapPct?: unknown;
  foraneoGapPct?: unknown;
}): ValidationResult<ValidatedProductInput> {
  const rawDesc = typeof input.description === "string" ? input.description : "";
  const description = cleanCatalogText(rawDesc);

  if (description.length < 2 || description.length > 250) {
    return {
      ok: false,
      error: "La descripción del producto debe tener entre 2 y 250 caracteres.",
    };
  }

  const divisasRes = parseOptionalProductPrice(input.priceDivisas, "Precio Divisas");
  if (!divisasRes.ok) return divisasRes;

  const refRes = parseOptionalProductPrice(input.priceReferencial, "Precio Referencial");
  if (!refRes.ok) return refRes;

  const foraneoRes = parseOptionalProductPrice(
    input.priceReferencialForaneo,
    "Precio Referencial Foráneo"
  );
  if (!foraneoRes.ok) return foraneoRes;

  const costRes = validateCostStructureInput({
    costUsd: input.costUsd,
    marginDivisasPct: input.marginDivisasPct,
    refGapPct: input.refGapPct,
    foraneoGapPct: input.foraneoGapPct,
  });
  if (!costRes.ok) return costRes;

  const priceStatus = computePriceStatus(divisasRes.data, refRes.data);

  return {
    ok: true,
    data: {
      description,
      normalizedDescription: normalizeCatalogKey(description),
      priceDivisas: divisasRes.data,
      priceReferencial: refRes.data,
      priceReferencialForaneo: foraneoRes.data,
      ...costRes.data,
      priceStatus,
    },
  };
}
