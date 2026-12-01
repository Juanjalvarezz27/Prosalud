export const AUDIT_ACTION_LABELS: Record<string, string> = {
  USER_CREATED: "Usuario creado",
  USER_UPDATED: "Usuario editado",
  USER_DEACTIVATED: "Usuario desactivado",
  USER_REACTIVATED: "Usuario reactivado",
  USER_PASSWORD_RESET: "Contraseña restablecida",
  BCV_RATE_MANUAL: "Tasa BCV manual",
  BCV_FALLBACK_USED: "Tasa BCV respaldo",
  BCV_AUTO_REJECTED: "Tasa BCV rechazada",
  PRODUCT_PRICE_UPDATED: "Cambio de precio",
  PRODUCT_CREATED: "Producto creado",
  PRODUCT_DELETED: "Producto eliminado",
  PRODUCT_UPDATED: "Producto editado",
  PRODUCT_DEACTIVATED: "Producto desactivado",
  PRODUCT_REACTIVATED: "Producto reactivado",
  PRODUCT_IMPORT_APPLIED: "Importación de catálogo",
  CATEGORY_CREATED: "Categoría creada",
  CATEGORY_UPDATED: "Categoría editada",
  CATEGORY_DEACTIVATED: "Categoría desactivada",
  CATEGORY_REACTIVATED: "Categoría reactivada",
  CLIENT_CREATED: "Cliente creado",
  CLIENT_UPDATED: "Cliente editado",
  CLIENT_IMPORT_APPLIED: "Importación de clientes",
  DISCOUNT_APPLIED: "Descuento aplicado",
  QUOTE_DELETED: "Cotización eliminada",
  QUOTE_CONVERTED: "Cotización convertida",
  DELIVERY_NOTE_CREATED: "Nota de entrega creada",
  PAYMENT_CREATED: "Pago registrado",
  NOTE_VOIDED: "Nota anulada",
};

export type AuditBadgeVariant = "info" | "success" | "warning" | "danger" | "neutral";

export function getAuditActionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action;
}

export function getAuditActionVariant(action: string): AuditBadgeVariant {
  if (action.includes("DEACTIVATED") || action.includes("DELETED") || action.includes("VOIDED")) return "danger";
  if (action.includes("CREATED") || action.includes("REACTIVATED")) return "success";
  if (action.includes("MANUAL") || action.includes("PASSWORD") || action.includes("DISCOUNT")) {
    return "warning";
  }
  return "info";
}
