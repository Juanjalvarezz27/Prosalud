export type CatalogPriceStatus = "COMPLETO" | "INCOMPLETO" | "SIN_PRECIO";

// Limpia espacios redundantes y normaliza Unicode para almacenamiento legible
export function cleanCatalogText(value: string): string {
  return value.trim().replace(/\s+/g, " ").normalize("NFC");
}

// Genera una clave determinista sin tildes ni distinción de mayúsculas para evitar duplicados
export function normalizeCatalogKey(value: string): string {
  return cleanCatalogText(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

// Calcula el estado de precio según la presencia de Divisas y Referencial (S1)
export function computePriceStatus(
  priceDivisas: unknown,
  priceReferencial: unknown
): CatalogPriceStatus {
  const hasDivisas = priceDivisas !== null && priceDivisas !== undefined && String(priceDivisas).trim() !== "";
  const hasReferencial =
    priceReferencial !== null && priceReferencial !== undefined && String(priceReferencial).trim() !== "";

  if (hasDivisas && hasReferencial) return "COMPLETO";
  if (hasDivisas || hasReferencial) return "INCOMPLETO";
  return "SIN_PRECIO";
}
