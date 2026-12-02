"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarDays,
  ExternalLink,
  FileText,
  UserCheck,
  Wallet,
} from "lucide-react";
import { getDeliveryNoteStatusMeta } from "@/src/components/delivery-notes/delivery-note-detail-view";
import { PaymentCollectionForm } from "@/src/components/delivery-notes/register-payment-modal";
import { Badge, Button, EmptyState, Modal, Skeleton } from "@/src/components/ui";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import { formatDateVe } from "@/src/lib/dates";
import type { DeliveryNoteDetail } from "@/src/lib/delivery-notes/queries";
import { formatBs, formatNumberVe, formatUsd } from "@/src/lib/format";
import { convertRefCentsToBsCents, parseCents, parseRate } from "@/src/lib/money";
import type { ClientReceivableGroup } from "@/src/lib/payments/queries";

export interface ClientCollectionModalProps {
  group: ClientReceivableGroup;
  canCreatePayment: boolean;
  bcvIndicator?: BcvIndicatorData;
  onClose: () => void;
  onPaid: () => void;
}

function getDueLabel(daysRemaining: number): string {
  if (daysRemaining < 0) {
    const abs = Math.abs(daysRemaining);
    return `Venció hace ${abs} ${abs === 1 ? "día" : "días"}`;
  }
  if (daysRemaining === 0) return "Vence hoy";
  return `Vence en ${daysRemaining} ${daysRemaining === 1 ? "día" : "días"}`;
}

// Modal amplio de cobranza agrupada por cliente (lista de notas + cobro directo sin modal anidado)
export function ClientCollectionModal({
  group,
  canCreatePayment,
  bcvIndicator,
  onClose,
  onPaid,
}: ClientCollectionModalProps) {
  const [selectedNoteId, setSelectedNoteId] = React.useState<string>(
    group.notes[0]?.id ?? ""
  );
  const [reloadTick, setReloadTick] = React.useState(0);
  const [noteState, setNoteState] = React.useState<
    | { status: "loading" }
    | { status: "error"; message: string }
    | { status: "ready"; note: DeliveryNoteDetail }
  >({ status: "loading" });

  // Si el listado de notas del cliente cambia tras un cobro, selecciona la siguiente nota disponible
  React.useEffect(() => {
    if (group.notes.length === 0) return;
    if (!group.notes.some((n) => n.id === selectedNoteId)) {
      setSelectedNoteId(group.notes[0].id);
    }
  }, [group.notes, selectedNoteId]);

  React.useEffect(() => {
    if (!selectedNoteId) return;
    let cancelled = false;
    setNoteState({ status: "loading" });

    fetch(`/api/delivery-notes/${selectedNoteId}`, { cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as {
          note?: DeliveryNoteDetail;
          error?: string;
        } | null;
        if (cancelled) return;
        if (!res.ok || !data?.note) {
          setNoteState({
            status: "error",
            message: data?.error ?? "No se pudo cargar la nota de entrega.",
          });
          return;
        }
        setNoteState({ status: "ready", note: data.note });
      })
      .catch(() => {
        if (!cancelled) {
          setNoteState({ status: "error", message: "Error de conexión." });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedNoteId, reloadTick]);

  const rateScaled = React.useMemo(() => {
    if (!bcvIndicator?.hasRate || !bcvIndicator.value) return null;
    try {
      const r = parseRate(bcvIndicator.value);
      return r > 0n ? r : null;
    } catch {
      return null;
    }
  }, [bcvIndicator]);

  const totalPendingRefCents = parseCents(group.totalPendingRef.toFixed(2));
  const totalPendingDivisasCents = parseCents(group.totalPendingDivisas.toFixed(2));
  const totalPendingBsCents = rateScaled
    ? convertRefCentsToBsCents(totalPendingRefCents, rateScaled)
    : null;

  const activeNoteSummary =
    group.notes.find((n) => n.id === selectedNoteId) ?? group.notes[0];

  return (
    <Modal
      open={true}
      onClose={onClose}
      title={group.clientName}
      description={
        group.clientRif
          ? `RIF · ${group.clientRif} · Cuenta por cobrar del cliente`
          : "Cuenta por cobrar del cliente"
      }
      titleIcon={<Wallet className="h-5 w-5" aria-hidden="true" />}
      size="2xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {group.clientId ? (
              <Link href={`/clientes/${group.clientId}`}>
                <Button type="button" size="sm" variant="outline">
                  <UserCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Ficha del cliente</span>
                </Button>
              </Link>
            ) : null}
          </div>
          <Button type="button" size="sm" variant="outline" onClick={onClose}>
            Cerrar
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Resumen consolidado del cliente */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/60 p-3.5 tabular-nums">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ps-teal-800)]">
              Deuda total del cliente
            </p>
            <p className="mt-1 text-lg font-bold text-[var(--ps-green-800)]">
              Divisas: {formatUsd(totalPendingDivisasCents)}
            </p>
            <p className="mt-0.5 text-sm font-bold text-[var(--ps-teal-800)]">
              Ref.: {formatUsd(totalPendingRefCents)}
              {totalPendingBsCents !== null ? ` · ${formatBs(totalPendingBsCents)}` : ""}
            </p>
          </div>

          <div className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ps-text-secondary)]">
              Notas abiertas
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--ps-text)]">
              {group.openNotesCount}
            </p>
            <p className="mt-0.5 text-xs text-[var(--ps-text-secondary)]">
              {group.overdueNotesCount > 0
                ? `${group.overdueNotesCount} vencida${group.overdueNotesCount === 1 ? "" : "s"}`
                : "Sin notas vencidas"}
            </p>
          </div>

          <div
            className={`rounded-[var(--ps-radius-lg)] border p-3.5 ${
              group.minDaysRemaining < 0
                ? "border-[var(--ps-danger-border)] bg-[var(--ps-danger-bg)]/60"
                : group.minDaysRemaining <= 3
                  ? "border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)]/60"
                  : "border-[var(--ps-border)] bg-white"
            }`}
          >
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ps-text-secondary)]">
              Vencimiento más próximo
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-base font-bold tabular-nums text-[var(--ps-text)]">
              <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
              {formatDateVe(group.earliestDueDate)}
            </p>
            <p
              className={`mt-0.5 text-xs font-semibold ${
                group.minDaysRemaining < 0
                  ? "text-[var(--ps-danger-text)]"
                  : group.minDaysRemaining <= 3
                    ? "text-[var(--ps-warn-text)]"
                    : "text-[var(--ps-text-secondary)]"
              }`}
            >
              {getDueLabel(group.minDaysRemaining)}
            </p>
          </div>
        </div>

        {/* Espacio de trabajo en 2 columnas: selector de nota + cobro directo */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[310px_minmax(0,1fr)]">
          {/* Columna izquierda: notas abiertas del cliente */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--ps-text-secondary)]">
                Notas por cobrar ({group.notes.length})
              </p>
              {activeNoteSummary ? (
                <Link
                  href={`/notas/${activeNoteSummary.id}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ps-teal-700)] hover:underline"
                >
                  <span>Ver nota</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </Link>
              ) : null}
            </div>

            <div className="space-y-2 max-h-[52vh] overflow-y-auto pr-1">
              {group.notes.map((n) => {
                const selected = n.id === selectedNoteId;
                const meta = getDeliveryNoteStatusMeta(n.status);
                const isOverdue = n.daysRemaining < 0;
                const noteRefCents = parseCents(n.pendingRefBalance.toFixed(2));
                const noteDivisasCents = parseCents(
                  (n.pendingDivisas ?? n.pendingRefBalance).toFixed(2)
                );
                const noteBsCents = rateScaled
                  ? convertRefCentsToBsCents(noteRefCents, rateScaled)
                  : null;

                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => setSelectedNoteId(n.id)}
                    className={`w-full rounded-[var(--ps-radius-md)] border p-3 text-left transition ${
                      selected
                        ? "border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/70 shadow-xs"
                        : "border-[var(--ps-border)] bg-white hover:border-[var(--ps-teal-border)]/70 hover:bg-[var(--ps-surface-subtle)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold tabular-nums text-[var(--ps-teal-800)]">
                        <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        Nota N° {n.noteNumber}
                      </span>
                      <Badge variant={meta.variant}>{meta.label}</Badge>
                    </div>

                    <div className="mt-2 space-y-0.5 tabular-nums">
                      <p className="text-sm font-bold text-[var(--ps-green-800)]">
                        Divisas: {formatUsd(noteDivisasCents)}
                      </p>
                      <p className="text-xs font-semibold text-[var(--ps-text)]">
                        Ref.: {formatUsd(noteRefCents)}
                        {noteBsCents !== null ? (
                          <span className="ml-1 text-[var(--ps-teal-700)]">
                            · {formatBs(noteBsCents)}
                          </span>
                        ) : null}
                      </p>
                    </div>

                    <p
                      className={`mt-1 text-[11px] font-medium ${
                        isOverdue
                          ? "text-[var(--ps-danger-text)]"
                          : n.daysRemaining <= 3
                            ? "text-[var(--ps-warn-text)]"
                            : "text-[var(--ps-text-secondary)]"
                      }`}
                    >
                      Vence {formatDateVe(n.dueDate)} · {getDueLabel(n.daysRemaining)}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Columna derecha: formulario directo de cobro */}
          <div className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-4 sm:p-5">
            {noteState.status === "loading" ? (
              <div className="space-y-3" aria-busy="true">
                <Skeleton rounded="md" className="h-16 w-full" />
                <Skeleton rounded="md" className="h-12 w-full" />
                <Skeleton rounded="md" className="h-40 w-full" />
              </div>
            ) : noteState.status === "error" ? (
              <EmptyState
                icon={<AlertTriangle className="h-5 w-5" aria-hidden="true" />}
                title="No se pudo cargar la nota"
                description={noteState.message}
                action={
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setReloadTick((t) => t + 1)}
                  >
                    Reintentar
                  </Button>
                }
              />
            ) : noteState.note.pendingRefBalance <= 0 ? (
              <EmptyState
                title={`Nota N° ${noteState.note.noteNumber} saldada`}
                description="Esta nota ya no tiene saldo pendiente. Selecciona otra nota del cliente o cierra el panel."
              />
            ) : !canCreatePayment ? (
              <div className="space-y-3">
                <p className="text-sm font-semibold text-[var(--ps-text)]">
                  Detalle de Nota N° {noteState.note.noteNumber}
                </p>
                <p className="text-xs text-[var(--ps-text-secondary)]">
                  Saldo pendiente: {formatNumberVe(noteState.note.pendingRefBalance)} $ ref.
                  No tienes permiso para registrar cobros.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ps-border)] pb-3">
                  <div>
                    <p className="text-sm font-bold text-[var(--ps-text)]">
                      Cobrar Nota N° {noteState.note.noteNumber}
                    </p>
                    <p className="text-xs text-[var(--ps-text-secondary)]">
                      Emitida el {formatDateVe(noteState.note.issuedAt)} · Selecciona productos o abona por monto
                    </p>
                  </div>
                </div>

                <PaymentCollectionForm
                  key={`${noteState.note.id}-${reloadTick}`}
                  note={noteState.note}
                  active={true}
                  bcvIndicator={bcvIndicator}
                  onPaid={() => {
                    setReloadTick((t) => t + 1);
                    onPaid();
                  }}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
