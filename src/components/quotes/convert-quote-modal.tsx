"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  FileCheck2,
  RefreshCw,
  UserCheck,
} from "lucide-react";
import { Button, Modal, Skeleton } from "@/src/components/ui";
import {
  evaluateInitialPayment,
  InitialPaymentSection,
  useInitialPaymentState,
} from "@/src/components/delivery-notes/initial-payment-section";
import type { ClientListItem } from "@/src/lib/clients/queries";
import type { QuoteConversionPreview } from "@/src/lib/delivery-notes/service";
import { formatNumberVe } from "@/src/lib/format";
import { parseCents, parseRate } from "@/src/lib/money";
import { notify } from "@/src/lib/notify";
import { QuoteClientSelector } from "./quote-client-selector";

export interface ConvertQuotePanelProps {
  quoteId: string;
  active: boolean;
  canCreateClient?: boolean;
  onCancel?: () => void;
  onConverted?: (noteId: string) => void;
}

type PreviewFetchState =
  | { requestKey: string; status: "ready"; preview: QuoteConversionPreview }
  | { requestKey: string; status: "error"; error: string };

// Panel de formalización de cotización en Nota de Entrega (ancho desktop, 2 columnas, sin modal sobre modal)
export function ConvertQuotePanel({
  quoteId,
  active,
  canCreateClient = true,
  onCancel,
  onConverted,
}: ConvertQuotePanelProps) {
  const router = useRouter();
  const [submitting, setSubmitting] = React.useState(false);
  const [fetchState, setFetchState] = React.useState<PreviewFetchState | null>(null);
  const [selectedClient, setSelectedClient] = React.useState<ClientListItem | null>(
    null
  );
  const [changingClient, setChangingClient] = React.useState(false);
  const [notes, setNotes] = React.useState("");
  const paymentState = useInitialPaymentState();

  const requestKey = active ? quoteId : "";

  React.useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const key = quoteId;

    async function loadPreview() {
      try {
        const res = await fetch(`/api/quotes/${quoteId}/convert`, {
          signal: controller.signal,
        });
        const data = (await res.json().catch(() => null)) as {
          preview?: QuoteConversionPreview;
          error?: string;
        } | null;

        if (controller.signal.aborted) return;

        if (!res.ok || !data?.preview) {
          setFetchState({
            requestKey: key,
            status: "error",
            error: data?.error ?? "No se pudo preparar la conversión.",
          });
          return;
        }

        setFetchState({ requestKey: key, status: "ready", preview: data.preview });
        setSelectedClient(null);
        setChangingClient(!data.preview.clientId || !data.preview.clientActive);
        setNotes("");
      } catch {
        if (!controller.signal.aborted) {
          setFetchState({
            requestKey: key,
            status: "error",
            error: "Error de conexión al verificar la tasa BCV.",
          });
        }
      }
    }

    void loadPreview();
    return () => controller.abort();
  }, [active, quoteId]);

  const loading = Boolean(
    active && (!fetchState || fetchState.requestKey !== requestKey)
  );
  const error =
    fetchState && fetchState.requestKey === requestKey && fetchState.status === "error"
      ? fetchState.error
      : null;
  const preview =
    fetchState && fetchState.requestKey === requestKey && fetchState.status === "ready"
      ? fetchState.preview
      : null;

  const paymentEvaluation = React.useMemo(() => {
    if (!preview) {
      return {
        isValid: true,
        error: null,
        payload: null,
        resultingTerm: "CREDITO" as const,
        remainingRefCents: 0n,
        remainingDivisasCents: 0n,
        canceledRefCents: 0n,
      };
    }
    const rateScaled = parseRate(preview.currentBcvRate);
    return evaluateInitialPayment({
      state: paymentState,
      lines: preview.lines.map((line) => ({
        description: line.description,
        totalRefCents: parseCents(line.totalRef),
        totalDivisasCents: parseCents(line.totalDivisas),
        totalRefForaneoCents:
          line.totalRefForaneo !== null ? parseCents(line.totalRefForaneo) : null,
      })),
      totalRefCents: parseCents(preview.totalRef),
      totalDivisasCents: parseCents(preview.totalDivisas),
      rateScaled: rateScaled > 0n ? rateScaled : null,
    });
  }, [paymentState, preview]);

  const effectiveClientId =
    selectedClient?.id ??
    (!changingClient && preview?.clientActive ? preview?.clientId : null);
  const hasFormalClient = Boolean(effectiveClientId);

  async function handleConfirm() {
    if (!preview || submitting) return;
    if (!effectiveClientId) {
      notify.warning("Selecciona o registra un cliente formal para emitir la nota.");
      return;
    }
    if (!paymentEvaluation.isValid) {
      notify.error(paymentEvaluation.error ?? "Revisa los datos del pago inicial.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/quotes/${quoteId}/convert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: effectiveClientId,
          confirmRateChange: true,
          notes: notes.trim() || null,
          initialPayment: paymentEvaluation.payload,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        deliveryNote?: { id: string; noteNumber: string };
        error?: string;
      } | null;

      if (!res.ok || !data?.deliveryNote) {
        notify.error(data?.error ?? "No se pudo convertir la cotización.");
        return;
      }

      notify.success(`Nota de Entrega N° ${data.deliveryNote.noteNumber} emitida`);
      if (onConverted) {
        onConverted(data.deliveryNote.id);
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

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton rounded="lg" className="h-28 w-full" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Skeleton rounded="lg" className="h-36 w-full" />
          <Skeleton rounded="lg" className="h-36 w-full" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-danger-border)] bg-[var(--ps-danger-bg)] p-4 text-sm font-medium text-[var(--ps-danger-text)]">
        {error}
      </div>
    );
  }

  if (!preview) return null;

  return (
    <div className="space-y-4">
      {/* 1. Cliente formal */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--ps-text-secondary)]">
            1. Cliente formal (obligatorio)
          </span>
          {changingClient && preview.clientId && preview.clientActive ? (
            <button
              type="button"
              onClick={() => {
                setChangingClient(false);
                setSelectedClient(null);
              }}
              className="text-xs font-semibold text-[var(--ps-teal-700)] hover:underline"
            >
              Mantener cliente original
            </button>
          ) : null}
        </div>

        {!changingClient && preview.clientId && preview.clientActive ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--ps-radius-lg)] border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)]/45 p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[var(--ps-green-800)] shadow-xs">
                <UserCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-bold text-[var(--ps-text)]">
                  {preview.clientName}
                </p>
                {preview.clientRif ? (
                  <p className="text-xs font-medium tabular-nums text-[var(--ps-text-secondary)]">
                    RIF · {preview.clientRif}
                  </p>
                ) : null}
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={() => setChangingClient(true)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Cambiar</span>
            </Button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {!selectedClient && !preview.clientId ? (
              <p className="rounded-[var(--ps-radius-md)] border border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--ps-warn-text)]">
                Este presupuesto no tiene cliente registrado. Selecciona o registra uno del directorio.
              </p>
            ) : !selectedClient && !preview.clientActive ? (
              <p className="rounded-[var(--ps-radius-md)] border border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--ps-warn-text)]">
                El cliente original ({preview.clientName}) está inactivo. Selecciona otro cliente activo.
              </p>
            ) : null}
            <QuoteClientSelector
              selectedClient={selectedClient}
              onSelectClient={setSelectedClient}
              allowQuickClient={false}
              title="Buscar o registrar cliente"
              canCreateClient={canCreateClient}
            />
          </div>
        )}
      </div>

      {/* 2. Montos a emitir */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--ps-text-secondary)]">
            2. Montos y tasa BCV vigente
          </span>
          <span
            className={`rounded-full border px-3 py-1 text-[11px] font-semibold tabular-nums ${
              preview.rateChanged
                ? "border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)] text-[var(--ps-warn-text)]"
                : "border-[var(--ps-green-border)] bg-[var(--ps-green-soft)] text-[var(--ps-green-800)]"
            }`}
          >
            {preview.rateChanged ? "Tasa actualizada" : "Tasa al día"} ·{" "}
            {formatNumberVe(preview.currentBcvRate, 2)} Bs/$
          </span>
        </div>

        {(() => {
          const showDivisasTotal =
            paymentState.preset !== "BS_FULL" &&
            paymentState.preset !== "BS_FORANEO_FULL";
          const showBsTotal =
            paymentState.preset !== "CASH_FULL" &&
            paymentState.preset !== "BS_FORANEO_FULL";
          const showForaneoTotal =
            paymentState.preset !== "CASH_FULL" &&
            paymentState.preset !== "BS_FULL";
          const visibleCards =
            (showDivisasTotal ? 1 : 0) +
            (showBsTotal ? 1 : 0) +
            (showForaneoTotal ? 1 : 0);

          return (
            <div
              className={`grid grid-cols-1 gap-3 tabular-nums ${
                visibleCards === 3
                  ? "sm:grid-cols-3"
                  : visibleCards === 2
                    ? "sm:grid-cols-2"
                    : ""
              }`}
            >
              {showDivisasTotal ? (
                <div className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)]/45 p-4">
                  <span className="block text-xs font-medium text-[var(--ps-text-secondary)]">
                    Total Dólares ($)
                  </span>
                  <span className="mt-1 block text-2xl font-bold text-[var(--ps-green-800)]">
                    ${formatNumberVe(preview.totalDivisas)}
                  </span>
                </div>
              ) : null}

              {showBsTotal ? (
                <div className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/45 p-4">
                  <span className="block text-xs font-medium text-[var(--ps-text-secondary)]">
                    Total Bolívares (${formatNumberVe(preview.totalRef)} ref.)
                  </span>
                  <span className="mt-1 block text-2xl font-bold text-[var(--ps-teal-700)]">
                    {formatNumberVe(preview.newTotalBs)} Bs.
                  </span>
                  {preview.rateChanged ? (
                    <span className="mt-0.5 block text-[11px] font-medium text-[var(--ps-warn-text)]">
                      Antes: {formatNumberVe(preview.quotedTotalBs)} Bs.
                    </span>
                  ) : null}
                </div>
              ) : null}

              {showForaneoTotal ? (
                <div className="rounded-[var(--ps-radius-lg)] border border-indigo-200 bg-indigo-50/55 p-4">
                  <span className="block text-xs font-medium text-[var(--ps-text-secondary)]">
                    {preview.totalRefForaneo !== null
                      ? `Total Bs Foráneo ($${formatNumberVe(preview.totalRefForaneo)} ref.)`
                      : preview.partialForaneo
                        ? `Bs Foráneo ($${formatNumberVe(preview.partialForaneo.totalRef)} · ${preview.partialForaneo.count}/${preview.partialForaneo.totalItems})`
                        : "Total Bs Foráneo"}
                  </span>
                  <span className="mt-1 block text-2xl font-bold text-indigo-700">
                    {preview.newTotalBsForaneo !== null
                      ? `${formatNumberVe(preview.newTotalBsForaneo)} Bs.`
                      : preview.partialForaneo
                        ? `${formatNumberVe(preview.partialForaneo.totalBs)} Bs.`
                        : "—"}
                  </span>
                  {preview.rateChanged && preview.quotedTotalBsForaneo !== null ? (
                    <span className="mt-0.5 block text-[11px] font-medium text-[var(--ps-warn-text)]">
                      Antes: {formatNumberVe(preview.quotedTotalBsForaneo)} Bs.
                    </span>
                  ) : preview.partialForaneo ? (
                    <span
                      title={preview.partialForaneo.firstProductName}
                      className="mt-0.5 block truncate text-[11px] text-[var(--ps-text-secondary)]"
                    >
                      Solo {preview.partialForaneo.firstProductName}
                      {preview.partialForaneo.count > 1
                        ? ` (+${preview.partialForaneo.count - 1})`
                        : ""}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })()}
      </div>

      {/* 3. Observaciones */}
      <label className="block space-y-2">
        <span className="block text-xs font-bold uppercase tracking-wider text-[var(--ps-text-secondary)]">
          3. Observaciones de entrega (opcional)
        </span>
        <textarea
          rows={2}
          maxLength={500}
          placeholder="Ej. Entregar en almacén principal, recibe encargado de compras…"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-inset)] p-3 text-sm text-[var(--ps-text)] focus:border-[var(--ps-teal-700)] focus:bg-white focus:outline-none"
        />
      </label>

      {/* 4. Condición y pago al emitir (7.6) */}
      <InitialPaymentSection
        state={paymentState}
        evaluation={paymentEvaluation}
        totalDivisasCents={parseCents(preview.totalDivisas)}
        totalBsCents={parseCents(preview.newTotalBs)}
        totalBsForaneoCents={
          preview.newTotalBsForaneo !== null
            ? parseCents(preview.newTotalBsForaneo)
            : null
        }
        disabled={submitting}
      />

      {/* Barra de acción */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ps-border)] pt-4">
        {onCancel ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={submitting}
            onClick={onCancel}
            className="gap-1.5"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Volver al detalle</span>
          </Button>
        ) : (
          <span />
        )}
        <Button
          type="button"
          size="md"
          variant="primary"
          disabled={submitting || !hasFormalClient || !paymentEvaluation.isValid}
          onClick={() => void handleConfirm()}
          className="gap-1.5"
        >
          <FileCheck2 className="h-4 w-4" />
          <span>{submitting ? "Emitiendo…" : "Emitir nota de entrega"}</span>
        </Button>
      </div>
    </div>
  );
}

interface ConvertQuoteModalProps {
  quoteId: string;
  open: boolean;
  canCreateClient?: boolean;
  onClose: () => void;
  onConverted?: (noteId: string) => void;
}

export function ConvertQuoteModal({
  quoteId,
  open,
  canCreateClient = true,
  onClose,
  onConverted,
}: ConvertQuoteModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Convertir en Nota de Entrega"
      description="Confirma el cliente formal, verifica los montos a la tasa vigente y emite la nota (plazo 10 días)."
      titleIcon={<FileCheck2 className="h-5 w-5" aria-hidden="true" />}
      size="xl"
    >
      <ConvertQuotePanel
        quoteId={quoteId}
        active={open}
        canCreateClient={canCreateClient}
        onCancel={onClose}
        onConverted={(noteId) => {
          onClose();
          onConverted?.(noteId);
        }}
      />
    </Modal>
  );
}
