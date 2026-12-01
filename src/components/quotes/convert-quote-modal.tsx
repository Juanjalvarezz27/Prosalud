"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, FileCheck2 } from "lucide-react";
import { QuoteClientSelector } from "./quote-client-selector";
import { Button, Modal, Skeleton } from "@/src/components/ui";
import type { ClientListItem } from "@/src/lib/clients/queries";
import type { QuoteConversionPreview } from "@/src/lib/delivery-notes/service";
import { formatNumberVe } from "@/src/lib/format";
import { notify } from "@/src/lib/notify";

interface ConvertQuoteModalProps {
  quoteId: string;
  open: boolean;
  canCreateClient?: boolean;
  onClose: () => void;
  onConverted?: (noteId: string) => void;
}

// Modal de conversión de cotización a nota de entrega con cliente formal obligatorio, cambio de cliente y aviso BCV (6.3 / 6.4 / S3)
export function ConvertQuoteModal({
  quoteId,
  open,
  canCreateClient = true,
  onClose,
  onConverted,
}: ConvertQuoteModalProps) {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<QuoteConversionPreview | null>(null);
  const [selectedClient, setSelectedClient] = React.useState<ClientListItem | null>(
    null
  );
  const [changingClient, setChangingClient] = React.useState(false);
  const [notes, setNotes] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setPreview(null);
    setSelectedClient(null);
    setChangingClient(false);
    setNotes("");

    async function loadPreview() {
      try {
        const res = await fetch(`/api/quotes/${quoteId}/convert`, {
          signal: controller.signal,
        });
        const data = (await res.json().catch(() => null)) as {
          preview?: QuoteConversionPreview;
          error?: string;
        } | null;

        if (!res.ok || !data?.preview) {
          setError(data?.error ?? "No se pudo preparar la conversión.");
          return;
        }

        setPreview(data.preview);
        if (!data.preview.clientId || !data.preview.clientActive) {
          setChangingClient(true);
        }
      } catch {
        if (!controller.signal.aborted) {
          setError("Error de conexión al verificar la tasa BCV.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadPreview();
    return () => controller.abort();
  }, [open, quoteId]);

  const effectiveClientId =
    selectedClient?.id ??
    (!changingClient && preview?.clientActive ? preview?.clientId : null);
  const hasFormalClient = Boolean(effectiveClientId);

  async function handleConfirm() {
    if (!preview || submitting) return;
    if (!effectiveClientId) {
      notify.warning("Debes seleccionar o registrar un cliente formal para emitir la nota.");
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

      notify.success(
        `Nota de Entrega N° ${data.deliveryNote.noteNumber} emitida`
      );
      onClose();
      if (onConverted) {
        onConverted(data.deliveryNote.id);
      } else {
        router.push(`/notas/${data.deliveryNote.id}`);
      }
      router.refresh();
    } catch {
      notify.error("Error de conexión al emitir la nota de entrega.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Convertir en nota de entrega"
      description={
        preview
          ? `${preview.quoteNumber} · Formaliza cliente, revisa tasa y agrega observaciones`
          : "Verificando precios y tasa BCV vigente…"
      }
      titleIcon={<FileCheck2 className="h-5 w-5" aria-hidden="true" />}
      size="md"
      footer={
        <>
          <Button
            size="sm"
            variant="secondary"
            disabled={submitting}
            onClick={onClose}
          >
            Cancelar
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={loading || submitting || !preview || !hasFormalClient}
            onClick={() => void handleConfirm()}
          >
            {submitting
              ? "Emitiendo…"
              : preview?.rateChanged
                ? "Confirmar y emitir nota"
                : "Emitir nota de entrega"}
          </Button>
        </>
      }
    >
      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : error ? (
        <p className="text-sm font-medium text-[var(--ps-danger-text)]">{error}</p>
      ) : preview ? (
        <div className="space-y-4">
          {/* 1. Cliente formal (obligatorio; permite asignar o cambiar) */}
          {!changingClient && preview.clientId && preview.clientActive ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-3.5">
              <div>
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-[var(--ps-text-secondary)]">
                  Cliente formal asignado
                </span>
                <p className="text-sm font-semibold text-[var(--ps-text)]">
                  {preview.clientName}
                </p>
                {preview.clientRif ? (
                  <p className="text-xs tabular-nums text-[var(--ps-text-secondary)]">
                    RIF · {preview.clientRif}
                  </p>
                ) : null}
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setChangingClient(true)}
              >
                Cambiar cliente
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              {!preview.clientId ? (
                <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)] px-3 py-2 text-xs font-medium text-[var(--ps-warn-text)]">
                  Este presupuesto ({preview.clientName}) no tiene un cliente formal vinculado. Selecciona o registra el cliente para emitir la nota de entrega.
                </div>
              ) : !preview.clientActive ? (
                <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)] px-3 py-2 text-xs font-medium text-[var(--ps-warn-text)]">
                  El cliente de esta cotización ({preview.clientName}) está inactivo. Selecciona o registra un cliente activo para emitir la nota.
                </div>
              ) : null}
              <QuoteClientSelector
                selectedClient={selectedClient}
                onSelectClient={setSelectedClient}
                allowQuickClient={false}
                title="Cliente formal de la nota (obligatorio)"
                canCreateClient={canCreateClient}
              />
            </div>
          )}

          {/* 2. Aviso de cambio de tasa BCV (S3) */}
          {preview.rateChanged ? (
            <div
              role="alert"
              className="rounded-[var(--ps-radius-md)] border border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)] p-3.5 text-xs text-[var(--ps-warn-text)] space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <p className="font-semibold">
                  La tasa BCV cambió desde que se cotizó (S3)
                </p>
              </div>
              <p>
                Se conservan los precios en dólares de la cotización, pero el total en Bs. se ajusta a la tasa vigente. Informa al cliente antes de emitir:
              </p>
              <div className="grid grid-cols-2 gap-2 rounded-lg bg-white/80 p-2.5 tabular-nums text-[var(--ps-text)]">
                <div>
                  <span className="block text-[10px] uppercase text-[var(--ps-text-secondary)]">
                    Bs. cotizado ({formatNumberVe(preview.quotedBcvRate, 4)})
                  </span>
                  <span className="text-sm font-semibold line-through text-[var(--ps-text-secondary)]">
                    {formatNumberVe(preview.quotedTotalBs)} Bs.
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase text-[var(--ps-text-secondary)]">
                    Bs. actual ({formatNumberVe(preview.currentBcvRate, 4)})
                  </span>
                  <span className="text-sm font-bold text-[var(--ps-teal-700)]">
                    {formatNumberVe(preview.newTotalBs)} Bs.
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-[var(--ps-radius-md)] border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)] p-3.5 text-xs text-[var(--ps-green-800)]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                La tasa BCV vigente ({formatNumberVe(preview.currentBcvRate, 4)} Bs/$) coincide con la cotización.
              </p>
            </div>
          )}

          {/* 3. Totales */}
          <div className="grid grid-cols-2 gap-3 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-3 tabular-nums">
            <div>
              <span className="block text-[11px] text-[var(--ps-text-secondary)]">
                Total Divisas ($)
              </span>
              <span className="text-base font-bold text-[var(--ps-green-800)]">
                ${formatNumberVe(preview.totalDivisas)}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-[var(--ps-text-secondary)]">
                Total Bs. a emitir
              </span>
              <span className="text-base font-bold text-[var(--ps-teal-700)]">
                {formatNumberVe(preview.newTotalBs)} Bs.
              </span>
            </div>
          </div>

          {/* 4. Observaciones opcionales */}
          <label className="block space-y-1.5">
            <span className="block text-xs font-semibold text-[var(--ps-text)]">
              Observaciones de entrega (opcional)
            </span>
            <textarea
              rows={2}
              maxLength={500}
              placeholder="Ej. Entregar en almacén principal…"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-[var(--ps-border)] bg-white p-2.5 text-sm text-[var(--ps-text)] focus:border-[var(--ps-teal-700)] focus:outline-none"
            />
          </label>
        </div>
      ) : null}
    </Modal>
  );
}
