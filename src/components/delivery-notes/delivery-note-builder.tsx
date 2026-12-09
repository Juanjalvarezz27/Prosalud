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
import { computeDeliveryNoteLineAllocations } from "@/src/lib/delivery-notes/balances";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import type { ClientListItem } from "@/src/lib/clients/queries";
import {
  clearLocalDraft,
  loadLocalDraft,
  saveLocalDraft,
} from "@/src/lib/draft-storage";
import { formatBs, formatUsd } from "@/src/lib/format";
import { parseRate } from "@/src/lib/money";
import { notify } from "@/src/lib/notify";
import {
  evaluateInitialPayment,
  InitialPaymentSection,
  useInitialPaymentState,
} from "./initial-payment-section";

export interface DeliveryNoteBuilderProps {
  initialClient?: ClientListItem | null;
  onCreated?: (noteId: string) => void;
  canCreateClient: boolean;
  bcvIndicator: BcvIndicatorData;
}

// Emisor formal de notas de entrega directas: 1) Cliente obligatorio, 2) Productos, 3) Observaciones (6.2 / R8)
export function DeliveryNoteBuilder({
  initialClient = null,
  onCreated,
  canCreateClient,
  bcvIndicator,
}: DeliveryNoteBuilderProps) {
  const router = useRouter();
  const [selectedClient, setSelectedClient] = React.useState<ClientListItem | null>(
    initialClient
  );
  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const draft = useOrderLinesDraft({
    bcvRateValue: bcvIndicator.value ?? "",
    documentLabel: "la nota",
  });
  const paymentState = useInitialPaymentState();

  const draftStorageKey = "prosalud:draft:delivery-note";
  const restoredRef = React.useRef(false);
  const submitIdempotencyKeyRef = React.useRef<string | null>(null);

  const { setLines, setGlobalDiscountType, setGlobalDiscountValue } = draft;

  React.useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    if (initialClient) return;

    const saved = loadLocalDraft<{
      lines?: Parameters<typeof setLines>[0];
      selectedClient?: ClientListItem | null;
      notes?: string;
      globalDiscountType?: Parameters<typeof setGlobalDiscountType>[0];
      globalDiscountValue?: string;
    }>(draftStorageKey);

    if (!saved) return;
    const hasContent =
      (saved.lines && saved.lines.length > 0) ||
      Boolean(saved.selectedClient) ||
      Boolean(saved.notes?.trim());
    if (!hasContent) return;

    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (saved.lines?.length) setLines(saved.lines);
      if (saved.selectedClient) setSelectedClient(saved.selectedClient);
      if (saved.notes) setNotes(saved.notes);
      if (saved.globalDiscountType) setGlobalDiscountType(saved.globalDiscountType);
      if (saved.globalDiscountValue) setGlobalDiscountValue(saved.globalDiscountValue);
      notify.info("Se recuperó el borrador de nota guardado localmente.");
    });
    return () => {
      cancelled = true;
    };
  }, [initialClient, setGlobalDiscountType, setGlobalDiscountValue, setLines]);

  React.useEffect(() => {
    const hasContent =
      draft.lines.length > 0 ||
      Boolean(selectedClient) ||
      Boolean(notes.trim()) ||
      Boolean(draft.globalDiscountValue.trim());

    if (!hasContent) {
      clearLocalDraft(draftStorageKey);
      return;
    }

    saveLocalDraft(draftStorageKey, {
      lines: draft.lines,
      selectedClient,
      notes,
      globalDiscountType: draft.globalDiscountType,
      globalDiscountValue: draft.globalDiscountValue,
    });
  }, [
    draft.globalDiscountType,
    draft.globalDiscountValue,
    draft.lines,
    notes,
    selectedClient,
  ]);

  const rateScaled = React.useMemo(() => {
    if (!bcvIndicator.hasRate || !bcvIndicator.value) return null;
    try {
      const r = parseRate(bcvIndicator.value);
      return r > 0n ? r : null;
    } catch {
      return null;
    }
  }, [bcvIndicator]);

  const paymentEvaluation = React.useMemo(() => {
    const allocations = computeDeliveryNoteLineAllocations(draft.totals);
    const lines = draft.lines.map((line, idx) => ({
      description: line.description,
      totalRefCents: allocations[idx]?.netRefCents ?? 0n,
      totalDivisasCents: allocations[idx]?.netDivisasCents ?? 0n,
    }));
    return evaluateInitialPayment({
      state: paymentState,
      lines,
      totalRefCents: draft.totals.totalRefCents,
      totalDivisasCents: draft.totals.totalDivisasCents,
      rateScaled,
    });
  }, [draft.lines, draft.totals, paymentState, rateScaled]);

  const canEmit =
    Boolean(selectedClient) &&
    draft.lines.length > 0 &&
    draft.totals.isValidTotal &&
    bcvIndicator.hasRate &&
    paymentEvaluation.isValid &&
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
    if (!paymentEvaluation.isValid) {
      notify.error(paymentEvaluation.error ?? "Revisa los datos del pago inicial.");
      return;
    }

    setSubmitting(true);
    try {
      if (!submitIdempotencyKeyRef.current) {
        submitIdempotencyKeyRef.current = crypto.randomUUID();
      }
      const res = await fetch("/api/delivery-notes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": submitIdempotencyKeyRef.current,
        },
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
          initialPayment: paymentEvaluation.payload,
        }),
      });

      const data = (await res.json().catch(() => null)) as {
        deliveryNote?: { id: string; noteNumber: string };
        error?: string;
      } | null;

      if (!res.ok || !data?.deliveryNote) {
        if (res.status >= 400 && res.status < 500) {
          submitIdempotencyKeyRef.current = null;
        }
        notify.error(data?.error ?? "No se pudo emitir la nota de entrega.");
        return;
      }
      submitIdempotencyKeyRef.current = null;

      clearLocalDraft(draftStorageKey);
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
      ) : bcvIndicator.isOutdated ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-[var(--ps-radius-lg)] border border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)] p-4 text-sm text-[var(--ps-warn-text)]"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>
            <span className="font-semibold">Tasa BCV desactualizada:</span>{" "}
            no hay tasa registrada para la fecha valor{" "}
            <span className="font-semibold tabular-nums">
              {bcvIndicator.formattedTargetDate}
            </span>
            . Se opera con la última tasa válida ({bcvIndicator.formattedValue}, del{" "}
            {bcvIndicator.formattedDate} · {bcvIndicator.sourceLabel}).
          </p>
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
      <section className="space-y-2 border-t border-[var(--ps-border)] pt-4 sm:border-t-0 sm:ps-layer-1 sm:rounded-[var(--ps-radius-lg)] sm:p-5">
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

      {/* 4. Condición y pago al emitir (7.6) */}
      <InitialPaymentSection
        state={paymentState}
        evaluation={paymentEvaluation}
        totalDivisasCents={draft.totals.totalDivisasCents}
        totalBsCents={draft.totals.totalBsCents}
        disabled={submitting}
      />

      {/* Pie sticky con totales inteligentes según condición de pago */}
      {(() => {
        const showDivisasTotal = paymentState.preset !== "BS_FULL";
        const showBsTotal = paymentState.preset !== "CASH_FULL";
        const singleCurrency = !showDivisasTotal || !showBsTotal;

        return (
          <aside className="rounded-[var(--ps-radius-xl)] border border-[var(--ps-border)] bg-[#edf4f6]/95 p-4 shadow-lg backdrop-blur-xl lg:sticky lg:bottom-0 lg:z-20">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div
                className={`grid gap-3 sm:flex sm:items-center sm:gap-0 sm:divide-x sm:divide-[var(--ps-border)] ${
                  singleCurrency ? "grid-cols-1" : "grid-cols-2 gap-4"
                }`}
              >
                {showDivisasTotal ? (
                  <div className="sm:pr-5">
                    <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                      Total Dólares ($)
                    </p>
                    <p className="text-lg font-bold tabular-nums text-[var(--ps-green-800)]">
                      {formatUsd(draft.totals.totalDivisasCents)}
                    </p>
                  </div>
                ) : null}
                {showBsTotal ? (
                  <div className={showDivisasTotal ? "sm:px-5" : "sm:pr-5"}>
                    <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                      Total Bolívares ({formatUsd(draft.totals.totalRefCents)} ref.)
                    </p>
                    <p className="text-lg font-bold tabular-nums text-[var(--ps-teal-700)]">
                      {formatBs(draft.totals.totalBsCents)}
                    </p>
                  </div>
                ) : null}
                <div
                  className={`sm:pl-5 ${
                    singleCurrency
                      ? "border-t border-[var(--ps-border)] pt-2.5 sm:border-t-0 sm:pt-0"
                      : "col-span-2 sm:col-span-1"
                  }`}
                >
                  <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                    Tasa BCV · {bcvIndicator.formattedDate || "Sin fecha"}
                  </p>
                  <p className="text-xs font-semibold tabular-nums text-[var(--ps-text)]">
                    {bcvIndicator.hasRate ? bcvIndicator.formattedValue : "Pendiente"} ·{" "}
                    {paymentEvaluation.resultingTerm === "CONTADO"
                      ? "Contado"
                      : "Crédito 10 días"}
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
        );
      })()}
    </div>
  );
}
