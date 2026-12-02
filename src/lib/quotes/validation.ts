import type { DiscountType, ProductPriceStatus } from "../../generated/prisma/client.ts";
import { parseCents, parseDecimalToScaled, type Cents } from "../money.ts";

export const MIN_LINE_QUANTITY = 1;
export const MAX_LINE_QUANTITY = 99_999;
export const MAX_QUOTE_LINES = 100;

export interface QuoteDiscountInput {
  type: DiscountType;
  value: string | number;
}

export interface QuotableProductCandidate {
  id: string;
  description: string;
  priceDivisas: string | number | null;
  priceReferencial: string | number | null;
  priceStatus: ProductPriceStatus;
  isActive: boolean;
}

// R1 / S1: Solo productos activos con ambos precios completos (> 0) pueden cotizarse
export function canAddProductToQuote(product: QuotableProductCandidate): {
  ok: true;
  priceDivisasCents: bigint;
  priceRefCents: bigint;
} | {
  ok: false;
  error: string;
} {
  if (!product.isActive) {
    return {
      ok: false,
      error: `El producto "${product.description}" está inactivo y no puede cotizarse.`,
    };
  }

  if (
    product.priceStatus !== "COMPLETO" ||
    product.priceDivisas === null ||
    product.priceReferencial === null
  ) {
    return {
      ok: false,
      error: `El producto "${product.description}" no tiene ambos precios completos.`,
    };
  }

  try {
    const priceDivisasCents = parseDecimalToScaled(product.priceDivisas, 2);
    const priceRefCents = parseDecimalToScaled(product.priceReferencial, 2);

    if (priceDivisasCents <= 0n || priceRefCents <= 0n) {
      return {
        ok: false,
        error: `El producto "${product.description}" debe tener precios mayores a 0,00.`,
      };
    }

    return { ok: true, priceDivisasCents, priceRefCents };
  } catch {
    return {
      ok: false,
      error: `Los precios de "${product.description}" no tienen un formato válido.`,
    };
  }
}

// R18: Cantidad de una línea debe ser entero de 1 a 99.999
export function validateLineQuantity(rawQuantity: unknown): {
  ok: true;
  quantity: number;
} | {
  ok: false;
  error: string;
} {
  const num =
    typeof rawQuantity === "number"
      ? rawQuantity
      : typeof rawQuantity === "string" && rawQuantity.trim() !== ""
        ? Number(rawQuantity.trim())
        : Number.NaN;

  if (
    !Number.isFinite(num) ||
    !Number.isInteger(num) ||
    num < MIN_LINE_QUANTITY ||
    num > MAX_LINE_QUANTITY
  ) {
    return {
      ok: false,
      error: `La cantidad debe ser un entero entre ${MIN_LINE_QUANTITY} y 99.999.`,
    };
  }

  return { ok: true, quantity: num };
}

// R18: Descuento por porcentaje (> 0 y <= 100) o monto (> 0 y <= base referencial)
export function validateDiscountInput(
  discount: QuoteDiscountInput,
  baseRefCents: Cents
): { ok: true; normalizedValue: string } | { ok: false; error: string } {
  const raw =
    typeof discount.value === "number"
      ? discount.value.toString()
      : discount.value.trim();

  if (!raw) {
    return { ok: false, error: "Ingresa un valor para el descuento." };
  }

  if (discount.type === "PERCENTAGE") {
    try {
      const scaled = parseDecimalToScaled(raw, 4);
      if (scaled <= 0n || scaled > 1_000_000n) {
        return {
          ok: false,
          error: "El descuento por porcentaje debe ser mayor que 0 y hasta 100%.",
        };
      }
      const normalized = raw.replace(",", ".");
      return { ok: true, normalizedValue: normalized };
    } catch {
      return {
        ok: false,
        error: "Ingresa un porcentaje válido (ej. 10 o 12,5).",
      };
    }
  }

  try {
    const amountCents = parseCents(raw);
    if (amountCents <= 0n) {
      return {
        ok: false,
        error: "El descuento por monto debe ser mayor que 0,00.",
      };
    }
    if (baseRefCents > 0n && amountCents > baseRefCents) {
      return {
        ok: false,
        error: "El descuento por monto no puede superar la base a la que se aplica.",
      };
    }
    const normalized = raw.replace(",", ".");
    return { ok: true, normalizedValue: normalized };
  } catch {
    return {
      ok: false,
      error: "Ingresa un monto de descuento válido con máximo 2 decimales.",
    };
  }
}

function hasDiscountValue(rawDiscount: unknown): boolean {
  if (!rawDiscount || typeof rawDiscount !== "object" || Array.isArray(rawDiscount)) {
    return false;
  }
  const d = rawDiscount as { type?: unknown; value?: unknown };
  const val = typeof d.value === "number" ? String(d.value) : typeof d.value === "string" ? d.value.trim() : "";
  return Boolean(d.type && val);
}

// Determina si el payload solicita descuento global o en alguna línea (para validar discounts:apply)
export function hasRequestedDiscounts(payload: {
  globalDiscount?: unknown;
  lines?: unknown;
}): boolean {
  if (hasDiscountValue(payload.globalDiscount)) {
    return true;
  }
  if (!Array.isArray(payload.lines)) {
    return false;
  }
  return payload.lines.some(
    (line) =>
      line !== null &&
      typeof line === "object" &&
      !Array.isArray(line) &&
      hasDiscountValue((line as { discount?: unknown }).discount)
  );
}
