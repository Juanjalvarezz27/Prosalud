import type { CatalogPriceStatus } from "./normalize";

export type PriceStatusBadgeVariant = "success" | "warning" | "danger";

export const PRICE_STATUS_LABELS: Record<CatalogPriceStatus, string> = {
  COMPLETO: "Completo",
  INCOMPLETO: "Incompleto",
  SIN_PRECIO: "Sin precio",
};

export function getPriceStatusLabel(status: CatalogPriceStatus): string {
  return PRICE_STATUS_LABELS[status] ?? status;
}

export function getPriceStatusVariant(
  status: CatalogPriceStatus
): PriceStatusBadgeVariant {
  if (status === "COMPLETO") return "success";
  if (status === "INCOMPLETO") return "warning";
  return "danger";
}
