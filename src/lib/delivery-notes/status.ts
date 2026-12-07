import type { DeliveryNoteEffectiveStatus } from "./queries.ts";

export type DeliveryNoteStatusBadgeVariant =
  | "success"
  | "danger"
  | "neutral"
  | "warning";

// Etiqueta y variante visual compartida entre servidor y cliente para estados de nota de entrega
export function getDeliveryNoteStatusMeta(status: DeliveryNoteEffectiveStatus): {
  label: string;
  variant: DeliveryNoteStatusBadgeVariant;
} {
  switch (status) {
    case "PAID":
      return { label: "Pagada", variant: "success" };
    case "OVERDUE":
      return { label: "Vencida", variant: "danger" };
    case "VOIDED":
      return { label: "Anulada", variant: "neutral" };
    default:
      return { label: "Pendiente", variant: "warning" };
  }
}
