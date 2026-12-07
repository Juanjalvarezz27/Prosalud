// Etiquetas, formateo y estado serializable del indicador global de Tasa BCV (2.6, 2.7)

import type { BcvRateSource } from "../../generated/prisma/client.ts";
import { formatRateVe } from "../format.ts";
import { parseDecimalToScaled, roundHalfUp } from "../money.ts";
import { getTargetBcvEffectiveDate } from "./dates.ts";
import type { ActiveBcvRateResult } from "./service.ts";

export type BcvSourceType = BcvRateSource;

export interface BcvIndicatorData {
  hasRate: boolean;
  value: string | null;
  formattedValue: string;
  effectiveDate: string | null;
  formattedDate: string;
  targetEffectiveDate: string;
  formattedTargetDate: string;
  source: BcvSourceType | null;
  sourceLabel: string;
  isOutdated: boolean;
  createdByName: string | null;
}

export const BCV_SOURCE_LABELS: Record<BcvSourceType, string> = {
  PRIMARY_API: "BCV (Principal)",
  FALLBACK_API: "Respaldo",
  MANUAL: "Manual",
};

export function getBcvSourceLabel(source: BcvSourceType | null): string {
  if (!source) return "Sin fuente";
  return BCV_SOURCE_LABELS[source] ?? source;
}

export function getBcvSourceVariant(
  source: BcvSourceType | null
): "success" | "warning" | "info" | "neutral" {
  switch (source) {
    case "PRIMARY_API":
      return "success";
    case "FALLBACK_API":
      return "warning";
    case "MANUAL":
      return "info";
    default:
      return "neutral";
  }
}

// Convierte YYYY-MM-DD a dd/MM/yyyy sin desplazamientos de zona horaria
export function formatBcvIsoDateVe(isoDate: string | null | undefined): string {
  if (!isoDate) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatBcvValueLabel(value: string | null | undefined): string {
  if (!value) return "Sin tasa";
  const scaled = parseDecimalToScaled(value, 8);
  const rounded2 = roundHalfUp(scaled, 1_000_000n, 0) * 1_000_000n;
  return `${formatRateVe(rounded2, 2)} Bs/$`;
}

// Construye el estado del indicador global para AppShell y banners de desactualización (R17)
export function buildBcvIndicatorData(
  active: ActiveBcvRateResult | null,
  now: Date | string | number = new Date()
): BcvIndicatorData {
  const targetEffectiveDate = active?.targetEffectiveDate ?? getTargetBcvEffectiveDate(now);
  const formattedTargetDate = formatBcvIsoDateVe(targetEffectiveDate);

  if (!active) {
    return {
      hasRate: false,
      value: null,
      formattedValue: "Sin tasa",
      effectiveDate: null,
      formattedDate: "—",
      targetEffectiveDate,
      formattedTargetDate,
      source: null,
      sourceLabel: "Sin fuente",
      isOutdated: true,
      createdByName: null,
    };
  }

  return {
    hasRate: true,
    value: active.rate.value,
    formattedValue: formatBcvValueLabel(active.rate.value),
    effectiveDate: active.rate.effectiveDate,
    formattedDate: formatBcvIsoDateVe(active.rate.effectiveDate),
    targetEffectiveDate,
    formattedTargetDate,
    source: active.rate.source,
    sourceLabel: getBcvSourceLabel(active.rate.source),
    isOutdated: active.isOutdated,
    createdByName: active.rate.createdByName,
  };
}
