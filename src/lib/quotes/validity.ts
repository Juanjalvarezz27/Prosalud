import {
  getCaracasCalendarDate,
  getCaracasDayStartUtc,
  QUOTE_VALIDITY_DAYS,
} from "../dates.ts";

export interface QuoteValidityStatus {
  isExpired: boolean;
  isValid: boolean;
  daysRemaining: number;
  label: string;
  badgeVariant: "success" | "warning" | "danger" | "neutral";
}

// R3 / R17 / S3 / S17: día 0 = creación; válida hasta el final del día 7 (hora de Caracas)
export function getQuoteValidityStatus(
  createdAt: Date | string,
  convertedAt?: Date | string | null,
  now: Date | string = new Date()
): QuoteValidityStatus {
  if (convertedAt) {
    return {
      isExpired: false,
      isValid: true,
      daysRemaining: 0,
      label: "Convertida",
      badgeVariant: "neutral",
    };
  }

  const createdCal = getCaracasCalendarDate(createdAt);
  const nowCal = getCaracasCalendarDate(now);

  const createdDayStart = getCaracasDayStartUtc(createdCal);
  const nowDayStart = getCaracasDayStartUtc(nowCal);

  const MS_PER_DAY = 86_400_000;
  const elapsedDays = Math.round(
    (nowDayStart.getTime() - createdDayStart.getTime()) / MS_PER_DAY
  );

  const daysRemaining = QUOTE_VALIDITY_DAYS - elapsedDays;

  if (daysRemaining < 0) {
    return {
      isExpired: true,
      isValid: false,
      daysRemaining: 0,
      label: "Vencida",
      badgeVariant: "danger",
    };
  }

  if (daysRemaining === 0) {
    return {
      isExpired: false,
      isValid: true,
      daysRemaining: 0,
      label: "Vence hoy",
      badgeVariant: "warning",
    };
  }

  if (daysRemaining === 1) {
    return {
      isExpired: false,
      isValid: true,
      daysRemaining: 1,
      label: "Vence en 1 día",
      badgeVariant: "warning",
    };
  }

  return {
    isExpired: false,
    isValid: true,
    daysRemaining,
    label: `Vence en ${daysRemaining} días`,
    badgeVariant: "success",
  };
}
