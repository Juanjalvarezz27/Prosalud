// Resolución de fecha valor (fecha de vigencia) de la tasa BCV según R17 y Anexo A.3

import {
  addCaracasDays,
  formatCalendarDateIso,
  getCaracasCalendarDate,
} from "../dates.ts";

/**
 * Devuelve la fecha valor (YYYY-MM-DD en America/Caracas) que debe regir para `now`.
 * Lunes a viernes: el mismo día.
 * Sábado y domingo: el lunes siguiente (R17 / S14 / A.3).
 */
export function getTargetBcvEffectiveDate(
  now: Date | string | number = new Date()
): string {
  const cal = getCaracasCalendarDate(now);
  const weekday = new Date(Date.UTC(cal.year, cal.month - 1, cal.day)).getUTCDay();

  if (weekday === 6) {
    return formatCalendarDateIso(addCaracasDays(cal, 2));
  }
  if (weekday === 0) {
    return formatCalendarDateIso(addCaracasDays(cal, 1));
  }
  return formatCalendarDateIso(cal);
}
