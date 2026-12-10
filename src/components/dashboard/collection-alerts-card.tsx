"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Clock,
  MessageCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  Badge,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  IconActionButton,
} from "@/src/components/ui";
import { WhatsAppPhoneModal } from "@/src/components/whatsapp/whatsapp-phone-modal";
import type {
  ClientOpenNoteSummary,
  CollectionAlertItem,
} from "@/src/lib/dashboard/queries";
import { formatNumberVe } from "@/src/lib/format";
import {
  buildCollectionReminderWhatsAppMessage,
  openWhatsAppChat,
  resolveWhatsAppPhone,
} from "@/src/lib/whatsapp/share";

interface CollectionAlertsCardProps {
  alerts: CollectionAlertItem[];
  clientOpenNotesByClientKey: Record<string, ClientOpenNoteSummary[]>;
  totalAlertsCount: number;
  bcvRate: number | null;
}

function formatDueBadge(daysRemaining: number, isOverdue: boolean): string {
  if (isOverdue) {
    const overdueDays = Math.abs(daysRemaining);
    return overdueDays === 1 ? "Vencida 1d" : `Vencida ${overdueDays}d`;
  }
  if (daysRemaining === 0) return "Vence hoy";
  if (daysRemaining === 1) return "Vence en 1d";
  return `Vence en ${daysRemaining}d`;
}

const ALERTS_PER_PAGE = 10;

export function CollectionAlertsCard({
  alerts,
  clientOpenNotesByClientKey,
  totalAlertsCount,
  bcvRate,
}: CollectionAlertsCardProps) {
  const [page, setPage] = React.useState(1);
  const [whatsappTarget, setWhatsappTarget] =
    React.useState<CollectionAlertItem | null>(null);
  const [phoneOverrides, setPhoneOverrides] = React.useState<
    Record<string, string>
  >({});

  const totalPages = Math.max(1, Math.ceil(alerts.length / ALERTS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const startIdx = (currentPage - 1) * ALERTS_PER_PAGE;
  const visibleAlerts = alerts.slice(startIdx, startIdx + ALERTS_PER_PAGE);

  function handleSendReminder(
    alert: CollectionAlertItem,
    explicitPhone?: string
  ) {
    const candidatePhone =
      explicitPhone ?? phoneOverrides[alert.noteId] ?? alert.clientPhone;
    const resolved = resolveWhatsAppPhone(candidatePhone);
    if (!resolved) {
      setWhatsappTarget(alert);
      return;
    }

    const clientOpenNotes = clientOpenNotesByClientKey[alert.clientKey] ?? [
      {
        noteNumber: alert.noteNumber,
        dueDate: alert.dueDate,
        daysRemaining: alert.daysRemaining,
        pendingRefBalance: alert.pendingRefBalance,
        pendingDivisas: alert.pendingDivisas,
      },
    ];

    const message = buildCollectionReminderWhatsAppMessage({
      clientName: alert.clientName,
      totalPendingRef: alert.clientPendingRef,
      totalPendingDivisas: alert.clientPendingDivisas,
      bcvRate,
      openNotes: clientOpenNotes.map((note) => ({
        noteNumber: note.noteNumber,
        dueDate: note.dueDate,
        daysRemaining: note.daysRemaining,
        pendingRefBalance: note.pendingRefBalance,
        pendingDivisas: note.pendingDivisas,
      })),
    });

    openWhatsAppChat(resolved, message);
    toast.success(`Abriendo WhatsApp para ${alert.clientName}`);
  }

  return (
    <>
      <Card layer={1} padding="lg" className="flex h-full min-w-0 flex-col justify-between">
        <div>
          <div className="flex items-start justify-between gap-2">
            <CardHeader>
              <CardTitle>Alertas de cobro</CardTitle>
              <CardDescription>
                Notas vencidas y próximas a vencer (≤ 3 días)
              </CardDescription>
            </CardHeader>
            <Badge
              variant={totalAlertsCount > 0 ? "warning" : "success"}
              hideDefaultIcon
              className="shrink-0 ps-tabular"
            >
              {totalAlertsCount}
            </Badge>
          </div>

          {alerts.length === 0 ? (
            <div className="mt-5 flex min-h-44 flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-6 text-center">
              <p className="text-sm font-medium text-[var(--ps-text)]">
                Sin alertas urgentes
              </p>
              <p className="mt-1 text-xs text-[var(--ps-text-secondary)]">
                No hay notas vencidas ni por vencer en los próximos 3 días.
              </p>
            </div>
          ) : (
            <ul className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {visibleAlerts.map((alert) => {
                const targetHref = alert.clientId
                  ? `/clientes/${encodeURIComponent(alert.clientId)}`
                  : `/cobranza?bucket=${alert.isOverdue ? "overdue" : "due_soon"}`;

                return (
                  <li
                    key={alert.noteId}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--ps-border)] bg-white/85 px-3 py-2.5 transition-colors hover:bg-white"
                  >
                    <Link
                      href={targetHref}
                      className="min-w-0 flex-1 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-green-700)]"
                    >
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                        <span className="line-clamp-2 text-sm font-semibold leading-snug text-[var(--ps-text)] sm:truncate">
                          {alert.clientName}
                        </span>
                        <Badge
                          variant={alert.isOverdue ? "danger" : "warning"}
                          icon={
                            alert.isOverdue ? (
                              <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                            ) : (
                              <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                            )
                          }
                          className="w-fit shrink-0 whitespace-nowrap ps-tabular"
                        >
                          {formatDueBadge(alert.daysRemaining, alert.isOverdue)}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-[var(--ps-text-secondary)] ps-tabular sm:mt-0.5">
                        Nota N° {alert.noteNumber} · Saldo{" "}
                        <strong className="font-semibold text-[var(--ps-text)]">
                          ${formatNumberVe(alert.pendingRefBalance)}
                        </strong>
                      </p>
                    </Link>

                    <IconActionButton
                      label={`Enviar recordatorio por WhatsApp a ${alert.clientName}`}
                      variant="whatsapp"
                      tooltipLabel="Recordatorio WhatsApp"
                      tooltipPosition="left"
                      onClick={() => handleSendReminder(alert)}
                    >
                      <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    </IconActionButton>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ps-border)] pt-3 text-xs">
          <span className="text-[var(--ps-text-secondary)] ps-tabular">
            {alerts.length > ALERTS_PER_PAGE
              ? `Mostrando ${startIdx + 1}–${Math.min(startIdx + ALERTS_PER_PAGE, alerts.length)} de ${alerts.length} alertas`
              : "Toca una alerta para ver al cliente"}
          </span>

          <div className="flex items-center gap-3">
            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage <= 1}
                  aria-label="Página anterior de alertas"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--ps-border)] bg-white text-[var(--ps-text)] transition-colors hover:bg-[var(--ps-surface-subtle)] disabled:pointer-events-none disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <span className="min-w-[4.5rem] text-center font-medium text-[var(--ps-text-secondary)] ps-tabular">
                  Pág. {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage >= totalPages}
                  aria-label="Página siguiente de alertas"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--ps-border)] bg-white text-[var(--ps-text)] transition-colors hover:bg-[var(--ps-surface-subtle)] disabled:pointer-events-none disabled:opacity-40"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            <Link
              href="/cobranza?bucket=overdue"
              className="whitespace-nowrap font-semibold text-[var(--ps-green-700)] hover:underline"
            >
              Ver cobranza →
            </Link>
          </div>
        </div>
      </Card>

      <WhatsAppPhoneModal
        open={Boolean(whatsappTarget)}
        clientName={whatsappTarget?.clientName ?? ""}
        initialPhone={
          whatsappTarget
            ? (phoneOverrides[whatsappTarget.noteId] ??
              whatsappTarget.clientPhone)
            : null
        }
        onClose={() => setWhatsappTarget(null)}
        onConfirm={(normalizedPhone) => {
          if (!whatsappTarget) return;
          setPhoneOverrides((prev) => ({
            ...prev,
            [whatsappTarget.noteId]: normalizedPhone,
          }));
          handleSendReminder(whatsappTarget, normalizedPhone);
          setWhatsappTarget(null);
        }}
      />
    </>
  );
}
