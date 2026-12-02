"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import {
  OrderLinesEditor,
  useOrderLinesDraft,
} from "@/src/components/quotes/order-lines-editor";
import { QuoteClientSelector } from "@/src/components/quotes/quote-client-selector";
import { Badge, Button } from "@/src/components/ui";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import type { ClientListItem } from "@/src/lib/clients/queries";
import { formatBs, formatUsd } from "@/src/lib/format";
import { notify } from "@/src/lib/notify";

export interface DeliveryNoteBuilderProps {
  onCreated?: (noteId: string) => void;
  canCreateClient: boolean;
  bcvIndicator: BcvIndicatorData;
}

// Emisor formal de notas de entrega directas: 1) Cliente obligatorio, 2) Productos, 3) Observaciones (6.2 / R8)
export function DeliveryNoteBuilder({
  onCreated,
  canCreateClient,
  bcvIndicator,
}: DeliveryNoteBuilderProps) {
  const router = useRouter();
  const [selectedClient, setSelectedClient] = React.useState<ClientListItem | null>(
    null
  );
  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const draft = useOrderLinesDraft({
    bcvRateValue: bcvIndicator.value ?? "",
    documentLabel: "la nota",
  });

  const canEmit =
    Boolean(selectedClient) &&
    draft.lines.length > 0 &&
    draft.totals.isValidTotal &&
    bcvIndicator.hasRate &&
    !submitting;

  async function handleEmitNote() {
    if (!selectedClient) {
      notify.warning("Selecciona o registra un cliente formal antes de emitir.");
      return;
    }
    if (draft.lines.length === 0) {
      notify.warning("Agrega al menos un producto con precio completo.");
      return;
    }
    if (!draft.totals.isValidTotal) {
      notify.error(
        draft.totals.discountError ??
          "Corrige los descuentos para que el total sea válido."
      );
      return;
    }
    if (!bcvIndicator.hasRate) {
      notify.error("No hay tasa BCV registrada para calcular el total en Bs.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/delivery-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: selectedClient.id,
          lines: draft.lines.map((line) => ({
            productId: line.productId,
            quantity: line.quantity,
            discount: line.discount?.value.trim() ? line.discount : null,
          })),
          globalDiscount: draft.globalDiscountValue.trim()
            ? {
                type: draft.globalDiscountType,
                value: draft.globalDiscountValue.trim(),
              }
            : null,
          notes: notes.trim() || null,
        }),
      });

      const data = (await res.json().catch(() => null)) as {
        deliveryNote?: { id: string; noteNumber: string };
        error?: string;
      } | null;

      if (!res.ok || !data?.deliveryNote) {
        notify.error(data?.error ?? "No se pudo emitir la nota de entrega.");
        return;
      }

      notify.success(`Nota de entrega N° ${data.deliveryNote.noteNumber} emitida`);

      if (onCreated) {
        onCreated(data.deliveryNote.id);
      } else {
        router.push(`/notas?noteId=${data.deliveryNote.id}`);
      }
      router.refresh();
    } catch {
      notify.error("Error de conexión al emitir la nota de entrega.");
    } finally {
      setSubmitting(false);
    }
  }

  const missingRequirement = !selectedClient
    ? "Selecciona un cliente registrado"
    : draft.lines.length === 0
      ? "Agrega al menos 1 producto"
      : null;

  return (
    <div className="space-y-5">
      {!bcvIndicator.hasRate ? (
        <div className="flex items-start gap-3 rounded-[var(--ps-radius-lg)] border border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)] p-4 text-sm text-[var(--ps-warn-text)]">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">No hay tasa BCV registrada</p>
            <p className="mt-0.5 text-xs">
              Para emitir una nota de entrega con montos en Bs., el sistema requiere una tasa BCV vigente.
            </p>
          </div>
        </div>
      ) : null}

      {/* 1. Cliente formal obligatorio */}
      <QuoteClientSelector
        selectedClient={selectedClient}
        onSelectClient={setSelectedClient}
        allowQuickClient={false}
        title="1. Cliente (obligatorio)"
        canCreateClient={canCreateClient}
      />

      {/* 2. Productos y descuentos */}
      <OrderLinesEditor
        stepTitle="2. Agregar productos"
        linesHeading="Productos en la nota"
        discountSectionTitle="Descuento global de la nota"
        emptyDescription="Usa el buscador de arriba para agregar productos a la nota de entrega."
        lines={draft.lines}
        quantityDrafts={draft.quantityDrafts}
        productQuantities={draft.productQuantities}
        totals={draft.totals}
        lineTotalsMap={draft.lineTotalsMap}
        globalDiscountType={draft.globalDiscountType}
        onGlobalDiscountTypeChange={draft.setGlobalDiscountType}
        globalDiscountValue={draft.globalDiscountValue}
        onGlobalDiscountValueChange={draft.setGlobalDiscountValue}
        onAddProduct={draft.handleAddProduct}
        onQuantityChange={draft.handleQuantityChange}
        onClearQuantityDraft={draft.clearQuantityDraft}
        onStepQuantity={draft.handleStepQuantity}
        onLineDiscountChange={draft.handleLineDiscountChange}
        onRemoveLine={draft.handleRemoveLine}
      />

      {/* 3. Observaciones de entrega (opcional) */}
      <section className="ps-layer-1 rounded-[var(--ps-radius-lg)] p-4 sm:p-5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[var(--ps-text)]">
            3. Observaciones de entrega
          </h2>
          <Badge variant="neutral" hideDefaultIcon>
            Opcional
          </Badge>
        </div>
        <textarea
          rows={2}
          maxLength={500}
          aria-label="Observaciones de entrega"
          placeholder="Ej. Entregar en almacén principal, recibe encargado de compras…"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full rounded-lg border border-[var(--ps-border)] bg-[var(--ps-inset)] p-3 text-sm text-[var(--ps-text)] focus:border-[var(--ps-teal-700)] focus:bg-white focus:outline-none"
        />
      </section>

      {/* Pie sticky con totales dobles */}
      <aside className="sticky bottom-0 z-20 rounded-[var(--ps-radius-xl)] border border-[var(--ps-border)] bg-[#edf4f6]/95 p-4 shadow-lg backdrop-blur-xl">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid grid-cols-2 gap-4 sm:flex sm:items-center sm:gap-0 sm:divide-x sm:divide-[var(--ps-border)]">
            <div className="sm:pr-5">
              <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                Total Dólares ($)
              </p>
              <p className="text-lg font-bold tabular-nums text-[var(--ps-green-800)]">
                {formatUsd(draft.totals.totalDivisasCents)}
              </p>
            </div>
            <div className="sm:px-5">
              <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                Total Bolívares ({formatUsd(draft.totals.totalRefCents)} ref.)
              </p>
              <p className="text-lg font-bold tabular-nums text-[var(--ps-teal-700)]">
                {formatBs(draft.totals.totalBsCents)}
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1 sm:pl-5">
              <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                Tasa BCV · {bcvIndicator.formattedDate || "Sin fecha"}
              </p>
              <p className="text-xs font-semibold tabular-nums text-[var(--ps-text)]">
                {bcvIndicator.hasRate ? bcvIndicator.formattedValue : "Pendiente"} · Plazo 10 días
              </p>
            </div>
          </div>

          <div className="flex flex-col items-stretch gap-1.5 sm:items-end">
            {missingRequirement ? (
              <span className="text-center text-[11px] font-medium text-[var(--ps-warn-text)] sm:text-right">
                {missingRequirement}
              </span>
            ) : null}
            <Button
              type="button"
              variant="primary"
              disabled={!canEmit}
              onClick={() => void handleEmitNote()}
              className="w-full sm:w-auto"
            >
              {submitting ? "Emitiendo…" : "Emitir nota de entrega"}
            </Button>
          </div>
        </div>
      </aside>
    </div>
  );
}
