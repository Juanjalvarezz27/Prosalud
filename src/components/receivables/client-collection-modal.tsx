"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarDays,
  ExternalLink,
  FileText,
  MessageCircle,
  UserCheck,
  Wallet,
} from "lucide-react";
import { getDeliveryNoteStatusMeta } from "@/src/components/delivery-notes/delivery-note-detail-view";
import { PaymentCollectionForm } from "@/src/components/delivery-notes/register-payment-modal";
import { WhatsAppPhoneModal } from "@/src/components/whatsapp/whatsapp-phone-modal";
import {
  Badge,
  Button,
  DualBalanceChoice,
  EmptyState,
  Modal,
  Skeleton,
} from "@/src/components/ui";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import { formatDateVe } from "@/src/lib/dates";
import type { DeliveryNoteDetail } from "@/src/lib/delivery-notes/queries";
import { notify } from "@/src/lib/notify";
import type { ClientReceivableGroup } from "@/src/lib/payments/queries";
import {
  buildCollectionReminderWhatsAppMessage,
  openWhatsAppChat,
  resolveWhatsAppPhone,
} from "@/src/lib/whatsapp/share";

export interface ClientCollectionModalProps {
  group: ClientReceivableGroup;
  canCreatePayment: boolean;
  bcvIndicator?: BcvIndicatorData;
  onOpenClientDetail?: (clientId: string) => void;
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
  onOpenClientDetail,
  onClose,
  onPaid,
}: ClientCollectionModalProps) {
  const [selectedNoteId, setSelectedNoteId] = React.useState<string>(
    group.notes[0]?.id ?? ""
  );
  const [reloadTick, setReloadTick] = React.useState(0);
  const [phoneModalOpen, setPhoneModalOpen] = React.useState(false);
  const [phoneOverride, setPhoneOverride] = React.useState<string | null>(null);
  const [noteFetchState, setNoteFetchState] = React.useState<
    | { requestKey: string; status: "error"; message: string }
    | { requestKey: string; status: "ready"; note: DeliveryNoteDetail }
    | null
  >(null);
  const groupNotesRef = React.useRef(group.notes);
  React.useEffect(() => {
    groupNotesRef.current = group.notes;
  }, [group.notes]);

  const effectiveNoteId = group.notes.some((n) => n.id === selectedNoteId)
    ? selectedNoteId
    : (group.notes[0]?.id ?? "");
  const currentRequestKey = `${effectiveNoteId}:${reloadTick}`;

  const noteState:
    | { status: "loading" }
    | { status: "error"; message: string }
    | { status: "ready"; note: DeliveryNoteDetail } =
    !noteFetchState || noteFetchState.requestKey !== currentRequestKey
      ? { status: "loading" }
      : noteFetchState.status === "error"
        ? { status: "error", message: noteFetchState.message }
        : { status: "ready", note: noteFetchState.note };

  React.useEffect(() => {
    if (!effectiveNoteId) return;
    const controller = new AbortController();
    const key = `${effectiveNoteId}:${reloadTick}`;

    fetch(`/api/delivery-notes/${effectiveNoteId}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as {
          deliveryNote?: DeliveryNoteDetail;
          note?: DeliveryNoteDetail;
          error?: string;
        } | null;
        if (controller.signal.aborted) return;
        const resolvedNote = data?.deliveryNote ?? data?.note;
        if (!res.ok || !resolvedNote) {
          setNoteFetchState({
            requestKey: key,
            status: "error",
            message: data?.error ?? "No se pudo cargar la nota de entrega.",
          });
          return;
        }
        setNoteFetchState({ requestKey: key, status: "ready", note: resolvedNote });
        if (reloadTick > 0 && resolvedNote.pendingRefBalance <= 0) {
          const nextPending = groupNotesRef.current.find(
            (n) => n.id !== effectiveNoteId && n.pendingRefBalance > 0
          );
          if (nextPending) {
            setSelectedNoteId(nextPending.id);
            notify.info(
              `Nota N° ${resolvedNote.noteNumber} saldada. Mostrando Nota N° ${nextPending.noteNumber}.`
            );
          }
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setNoteFetchState({
            requestKey: key,
            status: "error",
            message: "Error de conexión al consultar la nota.",
          });
        }
      });

    return () => {
      controller.abort();
    };
  }, [effectiveNoteId, reloadTick]);

  const activeRateValue = bcvIndicator?.hasRate ? bcvIndicator.value : null;

  function handleSendReminder(explicitPhone?: string) {
    const candidatePhone = explicitPhone ?? phoneOverride ?? group.clientPhone;
    const validPhone = resolveWhatsAppPhone(candidatePhone);
    if (!validPhone) {
      notify.warning(
        "El cliente no tiene un teléfono WhatsApp válido. Escríbelo para continuar."
      );
      setPhoneModalOpen(true);
      return;
    }

    const message = buildCollectionReminderWhatsAppMessage({
      clientName: group.clientName,
      totalPendingRef: group.totalPendingRef,
      totalPendingDivisas: group.totalPendingDivisas,
      bcvRate: activeRateValue,
      openNotes: group.notes.map((n) => ({
        noteNumber: n.noteNumber,
        pendingRefBalance: n.pendingRefBalance,
        pendingDivisas: n.pendingDivisas ?? n.pendingRefBalance,
        dueDate: n.dueDate,
        isOverdue: n.status === "OVERDUE",
      })),
    });

    openWhatsAppChat(validPhone, message);
    notify.success("Recordatorio de cobro abierto en WhatsApp.");
  }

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
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
            {group.clientId ? (
              onOpenClientDetail ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full whitespace-nowrap sm:w-auto"
                  onClick={() => onOpenClientDetail(group.clientId!)}
                >
                  <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="sm:hidden">Ver cliente</span>
                  <span className="hidden sm:inline">Ficha del cliente</span>
                </Button>
              ) : (
                <Link href={`/clientes/${group.clientId}`} className="w-full sm:w-auto">
                  <Button type="button" size="sm" variant="outline" className="w-full whitespace-nowrap sm:w-auto">
                    <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="sm:hidden">Ver cliente</span>
                    <span className="hidden sm:inline">Ficha del cliente</span>
                  </Button>
                </Link>
              )
            ) : null}
            {group.totalPendingRef > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="whatsapp"
                className="w-full gap-1.5 whitespace-nowrap sm:w-auto"
                onClick={() => handleSendReminder()}
              >
                <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="sm:hidden">Recordatorio</span>
                <span className="hidden sm:inline">Recordatorio de cobro</span>
              </Button>
            ) : null}
          </div>
          <Button type="button" size="sm" variant="outline" className="w-full sm:w-auto" onClick={onClose}>
            Cerrar
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Resumen superior ordenado: Deuda total a la izquierda + estado compacto a la derecha */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_270px]">
          <div className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-3.5 sm:p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ps-text-secondary)]">
              Deuda total del cliente
            </p>
            <DualBalanceChoice
              className="mt-2"
              compact
              divisas={group.totalPendingDivisas}
              refAmount={group.totalPendingRef}
              bcvRate={activeRateValue}
            />
          </div>

          <div className="flex flex-col justify-between gap-2.5 rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--ps-text-secondary)]">
                Notas abiertas
              </span>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tabular-nums text-[var(--ps-text)]">
                  {group.openNotesCount}
                </span>
                <Badge variant={group.overdueNotesCount > 0 ? "danger" : "info"}>
                  {group.overdueNotesCount > 0
                    ? `${group.overdueNotesCount} vencida${group.overdueNotesCount === 1 ? "" : "s"}`
                    : "Al día"}
                </Badge>
              </div>
            </div>

            <div className="border-t border-[var(--ps-border)] pt-2.5">
              <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                Vencimiento más próximo
              </p>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold tabular-nums text-[var(--ps-text)]">
                  <CalendarDays className="h-3.5 w-3.5 shrink-0 text-[var(--ps-teal-700)]" aria-hidden="true" />
                  {formatDateVe(group.earliestDueDate)}
                </span>
                <span
                  className={`text-xs font-semibold ${
                    group.minDaysRemaining < 0
                      ? "text-[var(--ps-danger-text)]"
                      : group.minDaysRemaining <= 3
                        ? "text-[var(--ps-warn-text)]"
                        : "text-[var(--ps-text-secondary)]"
                  }`}
                >
                  {getDueLabel(group.minDaysRemaining)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Selector horizontal intermedio de notas por cobrar */}
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--ps-text-secondary)]">
            Notas por cobrar ({group.notes.length})
          </p>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {group.notes.map((n) => {
              const selected = n.id === effectiveNoteId;
              const meta = getDeliveryNoteStatusMeta(n.status);
              const isOverdue = n.daysRemaining < 0;

              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setSelectedNoteId(n.id)}
                  className={`flex cursor-pointer flex-col justify-between gap-2 rounded-[var(--ps-radius-md)] border p-3 text-left transition ${
                    selected
                      ? "border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/65 shadow-xs ring-1 ring-[var(--ps-teal-border)]"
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

                  <DualBalanceChoice
                    compact
                    divisas={n.pendingDivisas ?? n.pendingRefBalance}
                    refAmount={n.pendingRefBalance}
                    bcvRate={activeRateValue}
                  />

                  <p
                    className={`text-[11px] font-medium ${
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

        {/* Panel ancho completo de cobro para la nota seleccionada */}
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[var(--ps-text)]">
                  Detalle de Nota N° {noteState.note.noteNumber}
                </p>
                <Link
                  href={`/notas/${noteState.note.id}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ps-teal-700)] hover:underline"
                >
                  <span>Ver nota</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </Link>
              </div>
              <DualBalanceChoice
                compact
                divisas={noteState.note.pendingDivisas}
                refAmount={noteState.note.pendingRefBalance}
                bcvRate={activeRateValue}
              />
              <p className="text-xs text-[var(--ps-text-secondary)]">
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
                    Emitida el {formatDateVe(noteState.note.issuedAt)}
                  </p>
                </div>
                <Link
                  href={`/notas/${noteState.note.id}`}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] px-3 py-1 text-xs font-semibold text-[var(--ps-teal-700)] transition hover:border-[var(--ps-teal-border)] hover:bg-[var(--ps-teal-soft)]/50"
                >
                  <span>Ver nota</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </Link>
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
      <WhatsAppPhoneModal
        open={phoneModalOpen}
        clientName={group.clientName}
        initialPhone={phoneOverride ?? group.clientPhone}
        onClose={() => setPhoneModalOpen(false)}
        onConfirm={(normalizedPhone) => {
          setPhoneOverride(normalizedPhone);
          handleSendReminder(normalizedPhone);
        }}
      />
    </Modal>
  );
}
