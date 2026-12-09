// Proveedores automáticos de tasa BCV: fuente principal y respaldo con fallback (2.2, 2.3)

import { formatCaracasIsoDate } from "../dates.ts";
import { getTargetBcvEffectiveDate } from "./dates.ts";

export interface ExternalBcvQuote {
  value: string;
  effectiveDate: string; // YYYY-MM-DD en America/Caracas
  provider: "ve.dolarapi.com" | "open.er-api.com";
}

export interface BcvFallbackFetchResult {
  quote: ExternalBcvQuote;
  source: "PRIMARY_API" | "FALLBACK_API";
  fallbackUsed: boolean;
  primaryError: string | null;
}

const PRIMARY_BCV_URL = "https://ve.dolarapi.com/v1/dolares/oficial";
const FALLBACK_BCV_URL = "https://open.er-api.com/v6/latest/USD";
const FETCH_TIMEOUT_MS = 3_500;

function validatePositiveRateString(rawRate: unknown, sourceLabel: string): string {
  if (typeof rawRate !== "number" && typeof rawRate !== "string") {
    throw new Error(`${sourceLabel} no incluyó un valor numérico válido.`);
  }

  const valueStr = String(rawRate).trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(valueStr)) {
    throw new Error(`El valor de ${sourceLabel} no es numérico válido.`);
  }

  const numericValue = Number(valueStr);
  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    throw new Error(`El valor de ${sourceLabel} debe ser mayor que cero.`);
  }

  // Si la fuente externa entrega más de 8 decimales, truncamos a 8 para cumplir R18
  if (valueStr.includes(".")) {
    const [intPart, decPart] = valueStr.split(".");
    if (decPart.length > 8) {
      return `${intPart}.${decPart.slice(0, 8)}`;
    }
  }

  return valueStr;
}

// Parsea y valida la respuesta JSON de ve.dolarapi.com
export function parsePrimaryBcvPayload(
  payload: unknown,
  fallbackNow: Date = new Date()
): ExternalBcvQuote {
  if (!payload || typeof payload !== "object") {
    throw new Error("Respuesta inválida de la fuente principal BCV.");
  }

  const data = payload as Record<string, unknown>;
  const value = validatePositiveRateString(data.promedio, "la fuente principal BCV");

  const effectiveDate =
    typeof data.fechaActualizacion === "string" && data.fechaActualizacion.trim()
      ? formatCaracasIsoDate(data.fechaActualizacion)
      : formatCaracasIsoDate(fallbackNow);

  return {
    value,
    effectiveDate,
    provider: "ve.dolarapi.com",
  };
}

// Parsea y valida la respuesta JSON de open.er-api.com (tasa VES)
export function parseFallbackBcvPayload(
  payload: unknown,
  fallbackNow: Date = new Date()
): ExternalBcvQuote {
  if (!payload || typeof payload !== "object") {
    throw new Error("Respuesta inválida de la fuente de respaldo BCV.");
  }

  const data = payload as Record<string, unknown>;
  const rates = data.rates;
  if (!rates || typeof rates !== "object") {
    throw new Error("La fuente de respaldo BCV no incluyó el objeto 'rates'.");
  }

  const ves = (rates as Record<string, unknown>).VES;
  const value = validatePositiveRateString(ves, "la fuente de respaldo BCV");

  const effectiveDate =
    typeof data.time_last_update_utc === "string" && data.time_last_update_utc.trim()
      ? formatCaracasIsoDate(data.time_last_update_utc)
      : formatCaracasIsoDate(fallbackNow);

  return {
    value,
    effectiveDate,
    provider: "open.er-api.com",
  };
}

async function fetchJsonWithTimeout(
  url: string,
  label: string,
  fetchImpl: typeof fetch
): Promise<unknown> {
  const response = await fetchImpl(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`${label} respondió HTTP ${response.status}.`);
  }

  return response.json();
}

export async function fetchPrimaryBcvRate(
  now: Date = new Date(),
  fetchImpl: typeof fetch = fetch
): Promise<ExternalBcvQuote> {
  const json = await fetchJsonWithTimeout(
    PRIMARY_BCV_URL,
    "Fuente principal BCV",
    fetchImpl
  );
  return parsePrimaryBcvPayload(json, now);
}

export async function fetchFallbackBcvRate(
  now: Date = new Date(),
  fetchImpl: typeof fetch = fetch
): Promise<ExternalBcvQuote> {
  const json = await fetchJsonWithTimeout(
    FALLBACK_BCV_URL,
    "Fuente de respaldo BCV",
    fetchImpl
  );
  return parseFallbackBcvPayload(json, now);
}

function normalizeFallbackWeekendDate(quote: ExternalBcvQuote): ExternalBcvQuote {
  // R17 / A.3: en fin de semana (sábado/domingo) la tasa rige para el lunes siguiente
  const targetForQuoteDay = getTargetBcvEffectiveDate(`${quote.effectiveDate}T16:00:00.000Z`);
  if (targetForQuoteDay > quote.effectiveDate) {
    return {
      ...quote,
      effectiveDate: targetForQuoteDay,
    };
  }
  return quote;
}

// Intenta la fuente principal y cae en el respaldo si falla, devuelve datos inválidos o está atrasada (2.3)
export async function fetchBcvRateWithFallback(options?: {
  now?: Date;
  primaryFetch?: typeof fetch;
  fallbackFetch?: typeof fetch;
}): Promise<BcvFallbackFetchResult> {
  const now = options?.now ?? new Date();
  const primaryFetch = options?.primaryFetch ?? fetch;
  const fallbackFetch = options?.fallbackFetch ?? fetch;
  const targetEffectiveDate = getTargetBcvEffectiveDate(now);

  try {
    const primaryQuote = await fetchPrimaryBcvRate(now, primaryFetch);

    if (primaryQuote.effectiveDate < targetEffectiveDate) {
      try {
        const rawFallback = await fetchFallbackBcvRate(now, fallbackFetch);
        const fallbackQuote = normalizeFallbackWeekendDate(rawFallback);
        const hasNewerDate = fallbackQuote.effectiveDate > primaryQuote.effectiveDate;
        const hasUpdatedValueSameDay =
          fallbackQuote.effectiveDate === primaryQuote.effectiveDate &&
          Number(fallbackQuote.value) !== Number(primaryQuote.value);

        if (hasNewerDate || hasUpdatedValueSameDay) {
          return {
            quote: fallbackQuote,
            source: "FALLBACK_API",
            fallbackUsed: true,
            primaryError: `Fuente principal desactualizada (${primaryQuote.effectiveDate} < ${targetEffectiveDate}).`,
          };
        }
      } catch {
        // Si el respaldo falla, conservamos la tasa válida de la fuente principal
      }
    }

    return {
      quote: primaryQuote,
      source: "PRIMARY_API",
      fallbackUsed: false,
      primaryError: null,
    };
  } catch (primaryErr) {
    const primaryError =
      primaryErr instanceof Error ? primaryErr.message : String(primaryErr);

    try {
      const quote = normalizeFallbackWeekendDate(
        await fetchFallbackBcvRate(now, fallbackFetch)
      );
      return {
        quote,
        source: "FALLBACK_API",
        fallbackUsed: true,
        primaryError,
      };
    } catch (fallbackErr) {
      const fallbackError =
        fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
      throw new Error(
        `Fallaron ambas fuentes BCV. Principal: ${primaryError} | Respaldo: ${fallbackError}`
      );
    }
  }
}
