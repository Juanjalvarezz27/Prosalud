"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  FileText,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Wallet,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  DualBalanceChoice,
  DualBalanceInline,
  Skeleton,
} from "@/src/components/ui";
import { getDeliveryNoteStatusMeta } from "@/src/components/delivery-notes/delivery-note-detail-view";
import { DeliveryNoteDetailModal } from "@/src/components/delivery-notes/delivery-note-detail-modal";
import { WhatsAppPhoneModal } from "@/src/components/whatsapp/whatsapp-phone-modal";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import { formatPhoneDisplay } from "@/src/lib/clients/normalize";
import type { ClientDetailItem } from "@/src/lib/clients/queries";
import { formatDateVe } from "@/src/lib/dates";
import { formatNumberVe } from "@/src/lib/format";
import { notify } from "@/src/lib/notify";
import type { ClientAccountSummary } from "@/src/lib/payments/queries";
import {
  buildCollectionReminderWhatsAppMessage,
  openWhatsAppChat,
  resolveWhatsAppPhone,
} from "@/src/lib/whatsapp/share";
import { ClientFormModal } from "./client-form-modal";

export interface ClientDetailViewProps {
  client: ClientDetailItem;
  accountSummary?: ClientAccountSummary;
  bcvRate?: number | string | null;
  bcvIndicator?: BcvIndicatorData;
  canManage: boolean;
  canCreatePayment?: boolean;
  inModal?: boolean;
  onEditFromModal?: (client: ClientDetailItem) => void;
  onOpenNote?: (noteId: string) => void;
}

export function ClientDetailSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Cargando ficha de cliente">
      <Card layer={1} padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Skeleton className="h-7 w-64" />
          <div className="flex gap-2">
            <Skeleton rounded="full" className="h-10 w-28" />
            <Skeleton rounded="full" className="h-10 w-28" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      </Card>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card layer={1} padding="lg">
          <Skeleton className="h-36 w-full" />
        </Card>
        <Card layer={1} padding="lg">
          <Skeleton className="h-36 w-full" />
        </Card>
      </div>
    </div>
  );
}

// Ficha del cliente con datos generales y secciones preparadas para crédito e historial (4.5)
export function ClientDetailView({
  client,
  accountSummary,
  bcvRate,
  bcvIndicator,
  canManage,
  canCreatePayment,
  inModal = false,
  onEditFromModal,
  onOpenNote,
}: ClientDetailViewProps) {
  const router = useRouter();
  const [editOpen, setEditOpen] = React.useState(false);
  const [accountOpen, setAccountOpen] = React.useState(false);
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const [selectedNoteId, setSelectedNoteId] = React.useState<string | null>(null);
  const [reminderPhoneModalOpen, setReminderPhoneModalOpen] = React.useState(false);
  const [reminderPhoneOverride, setReminderPhoneOverride] = React.useState<{
    key: string;
    phone: string;
  } | null>(null);

  const reminderPhoneKey = `${client.id}::${client.phone ?? ""}`;
  const scopedReminderPhone =
    reminderPhoneOverride?.key === reminderPhoneKey
      ? reminderPhoneOverride.phone
      : null;

  function handleSendCollectionReminder(explicitPhone?: string) {
    if (!accountSummary || accountSummary.totalPendingRef <= 0) return;
    const candidatePhone = explicitPhone ?? scopedReminderPhone ?? client.phone;
    const validPhone = resolveWhatsAppPhone(candidatePhone);
    if (!validPhone) {
      notify.warning(
        "El cliente no tiene un teléfono WhatsApp válido. Escríbelo para continuar."
      );
      setReminderPhoneModalOpen(true);
      return;
    }

    const openNotes = accountSummary.notes
      .filter((n) => n.status !== "VOIDED" && n.pendingRefBalance > 0)
      .map((n) => ({
        noteNumber: n.noteNumber,
        pendingRefBalance: n.pendingRefBalance,
        pendingDivisas: n.pendingDivisas,
        dueDate: n.dueDate,
        isOverdue: n.status === "OVERDUE",
      }));

    const message = buildCollectionReminderWhatsAppMessage({
      clientName: client.name,
      totalPendingRef: accountSummary.totalPendingRef,
      totalPendingDivisas: accountSummary.totalPendingDivisas,
      bcvRate,
      openNotes,
    });

    openWhatsAppChat(validPhone, message);
    notify.success("Recordatorio de cobro abierto en WhatsApp.");
  }

  return (
    <div className="space-y-4">
      {!inModal ? (
        <div>
          <Link
            href="/clientes"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Volver al directorio de clientes
          </Link>
        </div>
      ) : null}

      <div className="space-y-4 sm:ps-layer-1 sm:rounded-[var(--ps-radius-xl)] sm:p-6 sm:space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className={inModal ? "hidden space-y-1 sm:block" : "space-y-1"}>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-bold text-slate-900">{client.name}</h2>
            </div>
            <p className="text-sm font-medium text-slate-600 tabular-nums">
              {client.rif}
            </p>
          </div>

          <div className="grid w-full grid-cols-2 gap-2 [&>*]:w-full [&_button]:w-full [&>a]:justify-center sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:[&>*]:w-auto sm:[&_button]:w-auto">
            {client.isActive ? (
              <>
                <Link href={`/cotizaciones?newForClient=${client.id}`}>
                  <Button type="button" size="sm" variant="primary" className="gap-1.5">
                    <FileText className="h-4 w-4" />
                    Cotizar
                  </Button>
                </Link>
                <Link href={`/notas?newForClient=${client.id}`}>
                  <Button type="button" size="sm" variant="secondary" className="gap-1.5">
                    <Wallet className="h-4 w-4" />
                    Nota directa
                  </Button>
                </Link>
              </>
            ) : null}

            {client.phone ? (
              <a
                href={`https://wa.me/${client.phone}`}
                target="_blank"
                rel="noopener noreferrer"
                className="ps-pressable inline-flex min-h-9 items-center justify-center gap-1.5 rounded-[var(--ps-radius-md)] bg-[#16a34a] px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-[#15803d] sm:min-h-8 sm:py-0"
              >
                <MessageCircle className="h-4 w-4" />
                WhatsApp
              </a>
            ) : null}

            {canManage ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="gap-1.5"
                onClick={() => {
                  if (inModal && onEditFromModal) {
                    onEditFromModal(client);
                  } else {
                    setEditOpen(true);
                  }
                }}
              >
                <Pencil className="h-4 w-4" />
                Editar
              </Button>
            ) : null}
          </div>
        </div>

        <div className="divide-y divide-[var(--ps-border)] rounded-2xl border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] md:grid md:grid-cols-3 md:gap-4 md:divide-y-0 md:border-0 md:bg-transparent">
          <div className="space-y-0.5 px-3.5 py-2.5 md:ps-inset md:space-y-1 md:rounded-2xl md:p-4">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <Phone className="h-3.5 w-3.5" />
              Teléfono WhatsApp
            </p>
            <p className="text-sm font-semibold text-slate-900 tabular-nums">
              {formatPhoneDisplay(client.phone)}
            </p>
          </div>

          <div className="space-y-0.5 px-3.5 py-2.5 md:ps-inset md:space-y-1 md:rounded-2xl md:p-4">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <MapPin className="h-3.5 w-3.5" />
              Dirección fiscal / entrega
            </p>
            <p className="text-sm font-medium text-slate-900">
              {client.address ?? "Sin dirección registrada"}
            </p>
          </div>

          <div className="space-y-0.5 px-3.5 py-2.5 md:ps-inset md:space-y-1 md:rounded-2xl md:p-4">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <Calendar className="h-3.5 w-3.5" />
              Registro
            </p>
            <p className="text-sm font-medium text-slate-900 tabular-nums">
              {formatDateVe(client.createdAt)}
            </p>
            {client.createdByName ? (
              <p className="text-xs text-slate-500">
                Por {client.createdByName}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <section className="overflow-hidden rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white shadow-xs">
          <button
            type="button"
            aria-expanded={accountOpen}
            aria-controls="client-account"
            onClick={() => setAccountOpen((open) => !open)}
            className="ps-pressable flex min-h-16 w-full cursor-pointer flex-col gap-1.5 px-4 py-3 text-left hover:bg-[var(--ps-surface-subtle)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ps-teal-700)] sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-5"
          >
            <span className="flex w-full min-w-0 items-center justify-between gap-3 sm:w-auto sm:justify-start">
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--ps-radius-sm)] bg-[var(--ps-teal-soft)]/70 text-[var(--ps-teal-700)]">
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-[var(--ps-text)] sm:text-base">
                    Estado de cuenta y crédito
                  </span>
                  <span className="hidden text-xs text-[var(--ps-text-secondary)] sm:block">
                    {accountSummary
                      ? accountSummary.totalPendingRef > 0
                        ? `$${formatNumberVe(accountSummary.totalPendingDivisas)} efec. $ o $${formatNumberVe(accountSummary.totalPendingRef)} ref.${
                            accountSummary.overdueCount > 0
                              ? ` · ${accountSummary.overdueCount} ${accountSummary.overdueCount === 1 ? "vencida" : "vencidas"}`
                              : ""
                          }`
                        : "Sin saldo pendiente"
                      : "Consulta de saldo y pagos"}
                  </span>
                </span>
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[var(--ps-text-secondary)] transition-transform sm:hidden ${
                  accountOpen ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </span>
            <span className="block w-full border-t border-[var(--ps-border)]/70 pt-1.5 text-xs text-[var(--ps-text-secondary)] sm:hidden">
              {accountSummary
                ? accountSummary.totalPendingRef > 0
                  ? `$${formatNumberVe(accountSummary.totalPendingDivisas)} efec. $ o $${formatNumberVe(accountSummary.totalPendingRef)} ref.${
                      accountSummary.overdueCount > 0
                        ? ` · ${accountSummary.overdueCount} ${accountSummary.overdueCount === 1 ? "vencida" : "vencidas"}`
                        : ""
                    }`
                  : "Sin saldo pendiente"
                : "Consulta de saldo y pagos"}
            </span>
            <ChevronDown
              className={`hidden h-4 w-4 shrink-0 text-[var(--ps-text-secondary)] transition-transform sm:block ${
                accountOpen ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </button>
          {accountOpen ? (
            <div
              id="client-account"
              className="space-y-3.5 border-t border-[var(--ps-border)] p-3.5 sm:space-y-4 sm:p-5"
            >
              {accountSummary && accountSummary.totalPendingRef > 0 ? (
                <>
                  <div className="flex flex-col gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-3.5 sm:py-2.5">
                    <p className="text-xs text-emerald-900">
                      Envía un recordatorio por WhatsApp con el saldo pendiente y sus fechas de vencimiento.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="whatsapp"
                      className="w-full justify-center gap-1.5 sm:w-auto"
                      onClick={() => handleSendCollectionReminder()}
                    >
                      <MessageCircle className="h-4 w-4" aria-hidden="true" />
                      <span>Recordatorio de cobro</span>
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 gap-3 lg:grid-cols-3 tabular-nums">
                  <div className="space-y-1.5 sm:ps-inset sm:rounded-2xl sm:p-3.5">
                    <span className="block text-xs font-semibold text-slate-700">
                      Total adeudado
                    </span>
                    <DualBalanceChoice
                      className="sm:mt-2"
                      compact
                      divisas={accountSummary.totalPendingDivisas}
                      refAmount={accountSummary.totalPendingRef}
                      bcvRate={bcvRate}
                    />
                  </div>

                  {accountSummary.overduePendingRef > 0 ? (
                    <div className="space-y-1.5 sm:ps-inset sm:rounded-2xl sm:p-3.5">
                      <span className="block text-xs font-semibold text-[var(--ps-danger-text)]">
                        Monto vencido ({accountSummary.overdueCount})
                      </span>
                      <DualBalanceChoice
                        className="sm:mt-2"
                        compact
                        divisas={accountSummary.overduePendingDivisas}
                        refAmount={accountSummary.overduePendingRef}
                        bcvRate={bcvRate}
                      />
                    </div>
                  ) : (
                    <div className="ps-inset flex flex-col justify-center rounded-2xl p-3.5">
                      <span className="block text-xs text-slate-500">Estado de vencimiento</span>
                      <span className="mt-1 block text-sm font-semibold text-[var(--ps-green-800)]">
                        Al día · Sin notas vencidas
                      </span>
                    </div>
                  )}

                  <div className="ps-inset flex flex-col justify-center rounded-2xl p-3.5">
                    <span className="block text-xs text-slate-500">Notas abiertas / pagadas</span>
                    <span className="mt-1 block text-base font-semibold text-slate-900">
                      {accountSummary.pendingCount + accountSummary.overdueCount} abiertas ·{" "}
                      {accountSummary.paidCount} pagadas
                    </span>
                  </div>
                  </div>
                </>
              ) : (
                <div className="ps-inset flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs">
                  <span className="font-semibold text-[var(--ps-green-800)]">
                    Al día · Sin saldo pendiente
                  </span>
                  <span className="tabular-nums text-slate-600">
                    {accountSummary?.paidCount ?? 0} {(accountSummary?.paidCount ?? 0) === 1 ? "nota pagada" : "notas pagadas"}
                  </span>
                </div>
              )}
            </div>
          ) : null}
        </section>

        <section className="overflow-hidden rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white shadow-xs">
          <button
            type="button"
            aria-expanded={historyOpen}
            aria-controls="client-history"
            onClick={() => setHistoryOpen((open) => !open)}
            className="ps-pressable flex min-h-16 w-full cursor-pointer flex-col gap-1.5 px-4 py-3 text-left hover:bg-[var(--ps-surface-subtle)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ps-teal-700)] sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-5"
          >
            <span className="flex w-full min-w-0 items-center justify-between gap-3 sm:w-auto sm:justify-start">
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--ps-radius-sm)] bg-[var(--ps-teal-soft)]/70 text-[var(--ps-teal-700)]">
                  <FileText className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-[var(--ps-text)] sm:text-base">
                    Historial de compras y cotizaciones
                  </span>
                  <span className="hidden text-xs text-[var(--ps-text-secondary)] sm:block">
                    {accountSummary
                      ? `${accountSummary.notes.length} ${accountSummary.notes.length === 1 ? "nota de entrega" : "notas de entrega"} · ${accountSummary.quotes.length} ${accountSummary.quotes.length === 1 ? "cotización" : "cotizaciones"}`
                      : "Documentos asociados al cliente"}
                  </span>
                </span>
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[var(--ps-text-secondary)] transition-transform sm:hidden ${
                  historyOpen ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </span>
            <span className="block w-full border-t border-[var(--ps-border)]/70 pt-1.5 text-xs text-[var(--ps-text-secondary)] sm:hidden">
              {accountSummary
                ? `${accountSummary.notes.length} ${accountSummary.notes.length === 1 ? "nota de entrega" : "notas de entrega"} · ${accountSummary.quotes.length} ${accountSummary.quotes.length === 1 ? "cotización" : "cotizaciones"}`
                : "Documentos asociados al cliente"}
            </span>
            <ChevronDown
              className={`hidden h-4 w-4 shrink-0 text-[var(--ps-text-secondary)] transition-transform sm:block ${
                historyOpen ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </button>
          {historyOpen ? (
            <div
              id="client-history"
              className="space-y-3.5 border-t border-[var(--ps-border)] p-3.5 sm:space-y-4 sm:p-5"
            >
              {accountSummary && accountSummary.notes.length > 0 ? (
                <div className="space-y-2.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--ps-text-secondary)]">
                    Notas de entrega ({accountSummary.notes.length})
                  </h4>
                  <div className="space-y-2">
                    {accountSummary.notes.map((note) => {
                      const meta = getDeliveryNoteStatusMeta(note.status);
                      const isOpen = note.pendingRefBalance > 0 && note.status !== "VOIDED";
                      const hasPartialPayment = isOpen && note.pendingRefBalance < note.totalRef;

                      return (
                        <button
                          key={note.id}
                          type="button"
                          onClick={() => {
                            if (onOpenNote) {
                              onOpenNote(note.id);
                            } else {
                              setSelectedNoteId(note.id);
                            }
                          }}
                          className="ps-pressable flex w-full cursor-pointer flex-wrap items-center justify-between gap-3 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white px-3.5 py-3 text-left text-xs shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--ps-teal-border)] hover:shadow-sm"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="inline-flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full bg-[var(--ps-teal-soft)] px-2 text-xs font-bold tabular-nums text-[var(--ps-teal-700)]">
                              {note.noteNumber}
                            </span>
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-[var(--ps-text)] tabular-nums">
                                  Nota N° {note.noteNumber}
                                </span>
                                <Badge variant={meta.variant}>{meta.label}</Badge>
                              </div>
                              <p className="text-[11px] text-[var(--ps-text-secondary)] tabular-nums">
                                Emitida {formatDateVe(note.issuedAt)}
                                {isOpen ? ` · Vence ${formatDateVe(note.dueDate)}` : ""}
                              </p>
                            </div>
                          </div>

                          <div className="flex w-full flex-col items-start gap-0.5 border-t border-[var(--ps-border)] pt-2 text-left tabular-nums sm:ml-auto sm:w-auto sm:items-end sm:border-t-0 sm:pt-0 sm:text-right">
                            {isOpen ? (
                              <>
                                <span className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                                  {hasPartialPayment ? "Saldo pendiente" : "Por cobrar"}
                                </span>
                                <DualBalanceChoice
                                  compact
                                  className="mt-1 w-full sm:hidden"
                                  divisas={note.pendingDivisas}
                                  refAmount={note.pendingRefBalance}
                                  bcvRate={bcvRate}
                                />
                                <span className="hidden sm:inline">
                                  <DualBalanceInline
                                    divisas={note.pendingDivisas}
                                    refAmount={note.pendingRefBalance}
                                    bcvRate={bcvRate}
                                  />
                                </span>
                                {hasPartialPayment ? (
                                  <span className="text-[11px] text-[var(--ps-text-secondary)]">
                                    de ${formatNumberVe(note.totalRef)} ref.
                                  </span>
                                ) : null}
                              </>
                            ) : note.status === "PAID" && note.paidBreakdown ? (
                              <>
                                <span className="text-xs font-bold text-[var(--ps-green-800)]">
                                  {note.paidBreakdown.mode === "CASH_USD"
                                    ? `Pagado: $${formatNumberVe(note.paidBreakdown.totalCashUsd)} efec. $`
                                    : note.paidBreakdown.mode === "BS"
                                      ? `Pagado: ${formatNumberVe(note.paidBreakdown.totalBs)} Bs.`
                                      : `Mixto: $${formatNumberVe(note.paidBreakdown.totalCashUsd)} + ${formatNumberVe(note.paidBreakdown.totalBs)} Bs.`}
                                </span>
                                <span className="text-[11px] text-[var(--ps-text-secondary)]">
                                  Total nota: ${formatNumberVe(note.totalRef)} ref.
                                </span>
                              </>
                            ) : (
                              <span className="font-semibold text-[var(--ps-text-secondary)]">
                                ${formatNumberVe(note.totalRef)} ref.
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {accountSummary && accountSummary.quotes.length > 0 ? (
                <div className="space-y-2.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--ps-text-secondary)]">
                    Cotizaciones vigentes ({accountSummary.quotes.length})
                  </h4>
                  <div className="space-y-2">
                    {accountSummary.quotes.map((q) => (
                      <Link
                        key={q.id}
                        href={`/cotizaciones?quoteId=${q.id}`}
                        className="ps-pressable flex flex-wrap items-center justify-between gap-3 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white px-3.5 py-2.5 text-xs shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--ps-teal-border)] hover:shadow-sm"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[var(--ps-text)] tabular-nums">
                            {q.quoteNumber}
                          </span>
                          {q.isConverted ? (
                            <Badge variant="info">
                              Nota N° {q.convertedToNoteNumber ?? "—"}
                            </Badge>
                          ) : null}
                          <span className="text-[var(--ps-text-secondary)] tabular-nums">
                            · {formatDateVe(q.createdAt)}
                          </span>
                        </div>
                        <DualBalanceChoice
                          compact
                          className="w-full sm:hidden"
                          divisas={q.totalDivisas}
                          refAmount={q.totalRef}
                          bcvRate={bcvRate}
                        />
                        <span className="hidden sm:inline">
                          <DualBalanceInline
                            divisas={q.totalDivisas}
                            refAmount={q.totalRef}
                            bcvRate={bcvRate}
                          />
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}

              {(!accountSummary ||
                (accountSummary.notes.length === 0 &&
                  accountSummary.quotes.length === 0)) ? (
                <div className="ps-inset rounded-2xl p-4 text-sm text-slate-500">
                  Este cliente aún no tiene notas de entrega ni cotizaciones registradas.
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
      </div>

      <ClientFormModal
        open={editOpen}
        client={client}
        onClose={() => setEditOpen(false)}
        onSaved={() => {
          router.refresh();
        }}
      />

      <WhatsAppPhoneModal
        open={reminderPhoneModalOpen}
        clientName={client.name}
        initialPhone={scopedReminderPhone ?? client.phone}
        onClose={() => setReminderPhoneModalOpen(false)}
        onConfirm={(normalizedPhone) => {
          setReminderPhoneOverride({ key: reminderPhoneKey, phone: normalizedPhone });
          handleSendCollectionReminder(normalizedPhone);
        }}
      />

      {!onOpenNote && selectedNoteId ? (
        <DeliveryNoteDetailModal
          key={selectedNoteId}
          noteId={selectedNoteId}
          canVoid={canManage}
          canCreatePayment={Boolean(canCreatePayment)}
          bcvIndicator={bcvIndicator}
          backLabel="Volver al cliente"
          onBack={() => {
            setSelectedNoteId(null);
            router.refresh();
          }}
          onClose={() => {
            setSelectedNoteId(null);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
