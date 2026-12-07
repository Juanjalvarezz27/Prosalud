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
import { WhatsAppPhoneModal } from "@/src/components/whatsapp/whatsapp-phone-modal";
import { formatPhoneDisplay } from "@/src/lib/clients/normalize";
import type { ClientDetailItem } from "@/src/lib/clients/queries";
import { formatDateTimeVe, formatDateVe } from "@/src/lib/dates";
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
  canManage: boolean;
  inModal?: boolean;
  onEditFromModal?: (client: ClientDetailItem) => void;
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
  canManage,
  inModal = false,
  onEditFromModal,
}: ClientDetailViewProps) {
  const router = useRouter();
  const [editOpen, setEditOpen] = React.useState(false);
  const [accountOpen, setAccountOpen] = React.useState(false);
  const [historyOpen, setHistoryOpen] = React.useState(false);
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

      <Card layer={1} padding="lg" className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-bold text-slate-900">{client.name}</h2>
            </div>
            <p className="text-sm font-medium text-slate-600 tabular-nums">
              {client.rif}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {client.phone ? (
              <a
                href={`https://wa.me/${client.phone}`}
                target="_blank"
                rel="noopener noreferrer"
                className="ps-pressable inline-flex items-center gap-2 rounded-full bg-[#16a34a] px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-[#15803d]"
              >
                <MessageCircle className="h-4 w-4" />
                WhatsApp
              </a>
            ) : null}

            {canManage ? (
              <Button
                type="button"
                variant="secondary"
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

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="ps-inset rounded-2xl p-4 space-y-1">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <Phone className="h-3.5 w-3.5" />
              Teléfono WhatsApp
            </p>
            <p className="text-sm font-semibold text-slate-900 tabular-nums">
              {formatPhoneDisplay(client.phone)}
            </p>
          </div>

          <div className="ps-inset rounded-2xl p-4 space-y-1">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <MapPin className="h-3.5 w-3.5" />
              Dirección fiscal / entrega
            </p>
            <p className="text-sm font-medium text-slate-900">
              {client.address ?? "Sin dirección registrada"}
            </p>
          </div>

          <div className="ps-inset rounded-2xl p-4 space-y-1">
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
      </Card>

      <div className="space-y-3">
        <section className="overflow-hidden rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white shadow-xs">
          <button
            type="button"
            aria-expanded={accountOpen}
            aria-controls="client-account"
            onClick={() => setAccountOpen((open) => !open)}
            className="ps-pressable flex min-h-16 w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--ps-surface-subtle)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ps-teal-700)] sm:px-5"
          >
            <span className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--ps-radius-sm)] bg-[var(--ps-teal-soft)]/70 text-[var(--ps-teal-700)]">
                <Wallet className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[var(--ps-text)] sm:text-base">
                  Estado de cuenta y crédito
                </span>
                <span className="block text-xs text-[var(--ps-text-secondary)]">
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
              className={`h-4 w-4 shrink-0 text-[var(--ps-text-secondary)] transition-transform ${
                accountOpen ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </button>
          {accountOpen ? (
            <div
              id="client-account"
              className="space-y-4 border-t border-[var(--ps-border)] p-4 sm:p-5"
            >
              {accountSummary && accountSummary.totalPendingRef > 0 ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
                    <p className="text-xs text-emerald-900">
                      Envía un recordatorio por WhatsApp con el saldo pendiente y sus fechas de vencimiento.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="whatsapp"
                      className="gap-1.5"
                      onClick={() => handleSendCollectionReminder()}
                    >
                      <MessageCircle className="h-4 w-4" aria-hidden="true" />
                      <span>Recordatorio de cobro</span>
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 gap-3 lg:grid-cols-3 tabular-nums">
                  <div className="ps-inset rounded-2xl p-3.5">
                    <span className="block text-xs font-semibold text-slate-700">
                      Total adeudado
                    </span>
                    <DualBalanceChoice
                      className="mt-2"
                      compact
                      divisas={accountSummary.totalPendingDivisas}
                      refAmount={accountSummary.totalPendingRef}
                      bcvRate={bcvRate}
                    />
                  </div>

                  {accountSummary.overduePendingRef > 0 ? (
                    <div className="ps-inset rounded-2xl p-3.5">
                      <span className="block text-xs font-semibold text-[var(--ps-danger-text)]">
                        Monto vencido ({accountSummary.overdueCount})
                      </span>
                      <DualBalanceChoice
                        className="mt-2"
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

              {accountSummary && accountSummary.payments.length > 0 ? (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Últimos abonos y pagos
                  </h4>
                  <div className="space-y-2">
                    {accountSummary.payments.slice(0, 10).map((pay) => (
                      <div
                        key={pay.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] px-3 py-2 text-xs"
                      >
                        <div>
                          <Link
                            href={`/notas/${pay.deliveryNoteId}`}
                            className="font-semibold text-[var(--ps-teal-700)] hover:underline"
                          >
                            Nota N° {pay.noteNumber}
                          </Link>{" "}
                          <span className="text-slate-500">
                            · {formatDateTimeVe(pay.paidAt)} · {pay.creatorName}
                          </span>
                        </div>
                        <span className="font-bold tabular-nums text-[var(--ps-green-800)]">
                          -${formatNumberVe(pay.totalRefCanceled)} ref.
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  No hay pagos registrados para este cliente todavía.
                </p>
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
            className="ps-pressable flex min-h-16 w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--ps-surface-subtle)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ps-teal-700)] sm:px-5"
          >
            <span className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--ps-radius-sm)] bg-[var(--ps-teal-soft)]/70 text-[var(--ps-teal-700)]">
                <FileText className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[var(--ps-text)] sm:text-base">
                  Historial de compras y cotizaciones
                </span>
                <span className="block text-xs text-[var(--ps-text-secondary)]">
                  {accountSummary
                    ? `${accountSummary.notes.length} ${accountSummary.notes.length === 1 ? "nota de entrega" : "notas de entrega"} · ${accountSummary.quotes.length} ${accountSummary.quotes.length === 1 ? "cotización" : "cotizaciones"}`
                    : "Documentos asociados al cliente"}
                </span>
              </span>
            </span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-[var(--ps-text-secondary)] transition-transform ${
                historyOpen ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </button>
          {historyOpen ? (
            <div
              id="client-history"
              className="space-y-4 border-t border-[var(--ps-border)] p-4 sm:p-5"
            >
              {accountSummary && accountSummary.notes.length > 0 ? (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Notas de entrega
                  </h4>
                  <div className="space-y-2">
                    {accountSummary.notes.map((note) => {
                      const meta = getDeliveryNoteStatusMeta(note.status);
                      const isOpen = note.pendingRefBalance > 0 && note.status !== "VOIDED";
                      const hasPartialPayment = isOpen && note.pendingRefBalance < note.totalRef;

                      return (
                        <Link
                          key={note.id}
                          href={`/notas/${note.id}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] px-3.5 py-2.5 text-xs transition hover:border-[var(--ps-teal-border)]"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-900 tabular-nums">
                              Nota N° {note.noteNumber}
                            </span>
                            <Badge variant={meta.variant}>{meta.label}</Badge>
                            <span className="text-slate-500 tabular-nums">
                              · {formatDateVe(note.issuedAt)}
                              {isOpen ? ` (vence ${formatDateVe(note.dueDate)})` : ""}
                            </span>
                          </div>
                          <div className="flex flex-col items-end gap-0.5 tabular-nums text-right">
                            {isOpen ? (
                              <>
                                <span className="font-medium text-[var(--ps-text)]">
                                  {hasPartialPayment ? "Saldo: " : "Por cobrar: "}
                                  <DualBalanceInline
                                    divisas={note.pendingDivisas}
                                    refAmount={note.pendingRefBalance}
                                    bcvRate={bcvRate}
                                  />
                                </span>
                                {hasPartialPayment ? (
                                  <span className="text-[11px] text-slate-500">
                                    de ${formatNumberVe(note.totalRef)} ref.
                                  </span>
                                ) : null}
                              </>
                            ) : (
                              <DualBalanceInline
                                divisas={note.totalDivisas}
                                refAmount={note.totalRef}
                              />
                            )}
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {accountSummary && accountSummary.quotes.length > 0 ? (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Cotizaciones vigentes
                  </h4>
                  <div className="space-y-2">
                    {accountSummary.quotes.map((q) => (
                      <Link
                        key={q.id}
                        href={`/cotizaciones/${q.id}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] px-3 py-2 text-xs transition hover:border-[var(--ps-teal-border)]"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900 tabular-nums">
                            {q.quoteNumber}
                          </span>
                          {q.isConverted ? (
                            <Badge variant="info">
                              Nota N° {q.convertedToNoteNumber ?? "—"}
                            </Badge>
                          ) : null}
                          <span className="text-slate-500 tabular-nums">
                            · {formatDateVe(q.createdAt)}
                          </span>
                        </div>
                        <DualBalanceInline
                          divisas={q.totalDivisas}
                          refAmount={q.totalRef}
                          bcvRate={bcvRate}
                        />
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

    </div>
  );
}
