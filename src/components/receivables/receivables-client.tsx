"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  FileText,
  MessageCircle,
  Search,
  UserCheck,
  Wallet,
} from "lucide-react";
import { ClientDetailModal } from "@/src/components/clients/client-detail-modal";
import { ClientFormModal } from "@/src/components/clients/client-form-modal";
import { AppShell } from "@/src/components/layout/app-shell";
import { ClientCollectionModal } from "@/src/components/receivables/client-collection-modal";
import { WhatsAppPhoneModal } from "@/src/components/whatsapp/whatsapp-phone-modal";
import {
  Badge,
  Button,
  DualBalanceChoice,
  DualBalanceKpi,
  EmptyState,
  IconActionButton,
  Input,
  Pagination,
  Select,
  Skeleton,
  SkeletonPagination,
} from "@/src/components/ui";
import { useUrlSearchFilters } from "@/src/hooks/use-url-filters";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import type { ClientDetailItem } from "@/src/lib/clients/queries";
import { formatDateVe } from "@/src/lib/dates";
import { formatNumberVe } from "@/src/lib/format";
import { notify } from "@/src/lib/notify";
import type {
  ClientReceivableGroup,
  ClientReceivablesResponse,
  ReceivableFilterBucket,
} from "@/src/lib/payments/queries";
import {
  buildCollectionReminderWhatsAppMessage,
  openWhatsAppChat,
  resolveWhatsAppPhone,
} from "@/src/lib/whatsapp/share";

const BUCKET_OPTIONS: Array<{ value: ReceivableFilterBucket; label: string }> = [
  { value: "all", label: "Todos los clientes con deuda" },
  { value: "overdue", label: "Con notas vencidas" },
  { value: "due_soon", label: "Próximas a vencer (≤ 3d)" },
];

export function ReceivablesSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando cobranza">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <div
            key={index}
            className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-4"
          >
            <Skeleton className="h-3 w-32" />
            <Skeleton className="mt-3 h-7 w-36" />
            <Skeleton className="mt-3 h-3 w-28" />
          </div>
        ))}
      </div>
      <div className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-4">
        <div className="grid gap-3 md:grid-cols-2">
          <Skeleton rounded="lg" className="h-11 w-full" />
          <Skeleton rounded="lg" className="h-11 w-full" />
        </div>
        <Skeleton className="ml-auto mt-3 h-3 w-24" />
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => (
          <div
            key={index}
            className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-4"
          >
            <div className="flex items-center gap-3">
              <Skeleton rounded="lg" className="h-10 w-10 shrink-0" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-3 w-36" />
              </div>
              <Skeleton rounded="full" className="h-6 w-24" />
            </div>
            <Skeleton className="mt-4 h-4 w-2/3" />
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Skeleton rounded="lg" className="h-16 w-full" />
              <Skeleton rounded="lg" className="h-16 w-full" />
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-[var(--ps-border)] pt-3">
              <Skeleton className="h-7 w-28" />
              <Skeleton rounded="full" className="h-9 w-32" />
            </div>
          </div>
        ))}
      </div>
      <SkeletonPagination />
    </div>
  );
}

export interface ReceivablesClientProps {
  initialData: ClientReceivablesResponse;
  canCreatePayment: boolean;
  bcvIndicator?: BcvIndicatorData;
  userName?: string;
  userRole?: "admin" | "trabajador";
}

function getDueLabel(daysRemaining: number) {
  if (daysRemaining < 0) {
    const daysOverdue = Math.abs(daysRemaining);
    return `Vencida hace ${daysOverdue} ${daysOverdue === 1 ? "día" : "días"}`;
  }
  if (daysRemaining === 0) return "Vence hoy";
  return `Vence en ${daysRemaining} ${daysRemaining === 1 ? "día" : "días"}`;
}

// Panel paginado de cuentas por cobrar agrupado por cliente y ordenado por vencimiento (7.9)
export function ReceivablesClient({
  initialData,
  canCreatePayment,
  bcvIndicator,
  userName,
  userRole = "admin",
}: ReceivablesClientProps) {
  const router = useRouter();
  const [selectedClientKey, setSelectedClientKey] = React.useState<string | null>(null);
  const [detailClientId, setDetailClientId] = React.useState<string | null>(null);
  const [returnToCollectionKey, setReturnToCollectionKey] = React.useState<string | null>(null);
  const [editingClient, setEditingClient] = React.useState<ClientDetailItem | null>(null);
  const [whatsappTarget, setWhatsappTarget] = React.useState<ClientReceivableGroup | null>(null);
  const [phoneOverrides, setPhoneOverrides] = React.useState<Record<string, string>>({});
  const { query, setQuery, isPending, applyFilter } = useUrlSearchFilters(
    initialData.filters.q
  );

  const activeBucket = initialData.filters.bucket;
  const { summary } = initialData;
  const hasOverdue = summary.overdueCount > 0;
  const hasDueSoon = summary.dueSoonCount > 0;

  const activeRateValue = bcvIndicator?.hasRate ? bcvIndicator.value : null;

  const selectedGroup = React.useMemo(
    () => initialData.items.find((g) => g.key === selectedClientKey) ?? null,
    [initialData.items, selectedClientKey]
  );

  function handleSendReminder(group: ClientReceivableGroup, explicitPhone?: string) {
    const candidatePhone =
      explicitPhone ?? phoneOverrides[group.key] ?? group.clientPhone;
    const validPhone = resolveWhatsAppPhone(candidatePhone);
    if (!validPhone) {
      notify.warning(
        "El cliente no tiene un teléfono WhatsApp válido. Escríbelo para continuar."
      );
      setWhatsappTarget(group);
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
    <AppShell
      title="Cobranza"
      subtitle="Cartera de cuentas por cobrar agrupada por cliente y ordenada por vencimiento"
      bcvIndicator={bcvIndicator}
      userName={userName}
      userRole={userRole}
      headerActions={
        <Link href="/notas?status=paid">
          <Button size="sm" variant="secondary" className="gap-1.5">
            <FileText className="h-4 w-4" aria-hidden="true" />
            <span>Ver notas pagadas</span>
          </Button>
        </Link>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col justify-between rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-3.5 shadow-xs">
            <div className="flex items-start justify-between gap-2.5">
              <div>
                <p className="text-xs font-medium text-[var(--ps-text-secondary)]">
                  Total por cobrar
                </p>
                <DualBalanceKpi
                  divisas={summary.totalReceivableDivisas}
                  refAmount={summary.totalReceivableRef}
                  bcvRate={activeRateValue}
                />
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] text-[var(--ps-teal-800)]">
                <Wallet className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div className="mt-2.5 flex min-w-0 items-center justify-between gap-2 border-t border-[var(--ps-border)] pt-2.5 text-xs">
              <span className="min-w-0 truncate text-[var(--ps-text-secondary)]">
                {formatNumberVe(summary.openCount, 0)}{" "}
                {summary.openCount === 1 ? "nota abierta" : "notas abiertas"}
              </span>
              <span className="shrink-0 whitespace-nowrap rounded-full bg-[var(--ps-teal-soft)] px-2.5 py-0.5 font-semibold text-[var(--ps-teal-800)]">
                Cartera activa
              </span>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-3.5 shadow-xs">
            <div className="flex items-start justify-between gap-2.5">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[var(--ps-text-secondary)]">
                  Cobrado en el mes
                </p>
                <p className="mt-1.5 text-xl font-bold leading-tight tabular-nums text-[var(--ps-green-800)] sm:text-2xl">
                  ${formatNumberVe(summary.totalCollectedCashUsd)}{" "}
                  <span className="text-xs font-medium text-[var(--ps-text-secondary)]">
                    en efec. $
                  </span>
                </p>
                <p className="mt-0.5 text-xs font-semibold tabular-nums text-[var(--ps-teal-700)]">
                  + {formatNumberVe(summary.totalCollectedBs)} Bs.{" "}
                  <span className="font-normal text-[var(--ps-text-secondary)]">
                    (${formatNumberVe(summary.totalCollectedRef)} ref.)
                  </span>
                </p>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)] text-[var(--ps-green-800)]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div className="mt-2.5 flex min-w-0 items-center justify-between gap-2 border-t border-[var(--ps-border)] pt-2.5 text-xs">
              <span className="min-w-0 truncate text-[var(--ps-text-secondary)]">
                {formatNumberVe(summary.collectedCount, 0)}{" "}
                {summary.collectedCount === 1 ? "cobro" : "cobros"}
              </span>
              <div className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)]/75 px-1 py-0.5 font-semibold text-[var(--ps-green-800)]">
                <button
                  type="button"
                  aria-label="Mes anterior"
                  disabled={isPending}
                  onClick={() => {
                    const [yStr, mStr] = summary.collectedMonthKey.split("-");
                    let y = Number(yStr);
                    let m = Number(mStr) - 1;
                    if (m < 1) {
                      m = 12;
                      y -= 1;
                    }
                    applyFilter({
                      collectedMonth: `${y}-${String(m).padStart(2, "0")}`,
                    });
                  }}
                  className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full hover:bg-white/70 disabled:opacity-50"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <span className="px-1 text-[11px] tabular-nums">
                  {summary.collectedMonthLabel}
                </span>
                <button
                  type="button"
                  aria-label="Mes siguiente"
                  disabled={isPending || summary.isCurrentCollectedMonth}
                  onClick={() => {
                    const [yStr, mStr] = summary.collectedMonthKey.split("-");
                    let y = Number(yStr);
                    let m = Number(mStr) + 1;
                    if (m > 12) {
                      m = 1;
                      y += 1;
                    }
                    applyFilter({
                      collectedMonth: `${y}-${String(m).padStart(2, "0")}`,
                    });
                  }}
                  className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full hover:bg-white/70 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-3.5 shadow-xs">
            <div className="flex items-start justify-between gap-2.5">
              <div>
                <p className="text-xs font-medium text-[var(--ps-text-secondary)]">
                  Saldo vencido
                </p>
                <DualBalanceKpi
                  divisas={summary.totalOverdueDivisas}
                  refAmount={summary.totalOverdueRef}
                  bcvRate={activeRateValue}
                  tone={hasOverdue ? "danger" : "default"}
                />
              </div>
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                  hasOverdue
                    ? "border-[var(--ps-danger-border)] bg-[var(--ps-danger-bg)] text-[var(--ps-danger-text)]"
                    : "border-[var(--ps-green-border)] bg-[var(--ps-green-soft)] text-[var(--ps-green-800)]"
                }`}
              >
                <Clock3 className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div className="mt-2.5 flex min-w-0 items-center justify-between gap-2 border-t border-[var(--ps-border)] pt-2.5 text-xs">
              <span className="min-w-0 truncate text-[var(--ps-text-secondary)]">
                {formatNumberVe(summary.overdueCount, 0)}{" "}
                {summary.overdueCount === 1 ? "nota vencida" : "notas vencidas"}
              </span>
              <span
                className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 font-semibold ${
                  hasOverdue
                    ? "bg-[var(--ps-danger-bg)] text-[var(--ps-danger-text)]"
                    : "bg-[var(--ps-green-soft)] text-[var(--ps-green-800)]"
                }`}
              >
                {hasOverdue ? "Requiere atención" : "Sin retrasos"}
              </span>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-3.5 shadow-xs">
            <div className="flex items-start justify-between gap-2.5">
              <div>
                <p className="text-xs font-medium text-[var(--ps-text-secondary)]">
                  Próximas a vencer
                </p>
                <p
                  className={`mt-1.5 text-2xl font-bold tabular-nums ${
                    hasDueSoon
                      ? "text-[var(--ps-warn-text)]"
                      : "text-[var(--ps-green-800)]"
                  }`}
                >
                  {formatNumberVe(summary.dueSoonCount, 0)}
                </p>
              </div>
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                  hasDueSoon
                    ? "border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)] text-[var(--ps-warn-text)]"
                    : "border-[var(--ps-green-border)] bg-[var(--ps-green-soft)] text-[var(--ps-green-800)]"
                }`}
              >
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <div className="mt-2.5 flex min-w-0 items-center justify-between gap-2 border-t border-[var(--ps-border)] pt-2.5 text-xs">
              <span className="min-w-0 truncate text-[var(--ps-text-secondary)]">
                Próximos 3 días
              </span>
              <span
                className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 font-semibold ${
                  hasDueSoon
                    ? "bg-[var(--ps-warn-bg)] text-[var(--ps-warn-text)]"
                    : "bg-[var(--ps-green-soft)] text-[var(--ps-green-800)]"
                }`}
              >
                {hasDueSoon ? "Por gestionar" : "Sin urgencias"}
              </span>
            </div>
          </div>
        </div>

        <section
          aria-label="Filtros de cuentas por cobrar"
          className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-3 shadow-xs"
        >
          <div className="grid gap-3 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Input
              label="Buscar cliente o nota"
              aria-label="Buscar cuentas por cobrar por cliente, RIF o nota"
              placeholder="Cliente, RIF o N° de nota…"
              surface="white"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
            />
            <Select
              label="Filtrar por vencimiento"
              value={activeBucket}
              onChange={(event) => {
                const bucket =
                  BUCKET_OPTIONS.find((option) => option.value === event.target.value)
                    ?.value ?? "all";
                applyFilter({ bucket: bucket === "all" ? null : bucket });
              }}
              options={BUCKET_OPTIONS}
            />
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            <div>
              {query.trim() !== "" || activeBucket !== "all" ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setQuery("");
                    applyFilter({ q: null, bucket: null });
                  }}
                >
                  Limpiar filtros
                </Button>
              ) : null}
            </div>
            <p className="text-xs text-[var(--ps-text-secondary)]">
              {formatNumberVe(initialData.pagination.total, 0)}{" "}
              {initialData.pagination.total === 1
                ? "cliente con saldo"
                : "clientes con saldo"}
            </p>
          </div>
        </section>

        {isPending ? (
          <ReceivablesSkeleton />
        ) : initialData.items.length === 0 ? (
          <EmptyState
            icon={<Wallet className="h-6 w-6" aria-hidden="true" />}
            title="Sin cuentas por cobrar pendientes"
            description={
              initialData.filters.q || activeBucket !== "all"
                ? "No hay clientes que coincidan con el filtro seleccionado."
                : "¡Excelente! Todas las notas de entrega activas están al día."
            }
          />
        ) : (
          <div className="grid items-stretch gap-3 md:grid-cols-2 xl:grid-cols-3">
            {initialData.items.map((group) => {
              const isOverdue = group.minDaysRemaining < 0;
              const isDueSoon = !isOverdue && group.minDaysRemaining <= 3;
              const dueLabel = getDueLabel(group.minDaysRemaining);

              return (
                <article
                  key={group.key}
                  className={`relative flex h-full flex-col rounded-[var(--ps-radius-lg)] border bg-white p-4 shadow-xs transition duration-200 hover:z-20 hover:-translate-y-0.5 hover:border-[var(--ps-teal-border)] hover:shadow-md focus-within:z-20 ${
                    isOverdue ? "border-[var(--ps-danger-border)]" : "border-[var(--ps-border)]"
                  }`}
                >

                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] text-[var(--ps-teal-800)]">
                      <UserCheck className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="flex min-h-[2.625rem] min-w-0 flex-1 items-center">
                      {group.clientId ? (
                        <button
                          type="button"
                          onClick={() => {
                            setReturnToCollectionKey(null);
                            setDetailClientId(group.clientId);
                          }}
                          className="block cursor-pointer text-left text-[15px] font-bold leading-snug text-[var(--ps-text)] transition-colors hover:text-[var(--ps-teal-700)] hover:underline"
                        >
                          {group.clientName}
                        </button>
                      ) : (
                        <p className="text-[15px] font-bold leading-snug text-[var(--ps-text)]">
                          {group.clientName}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-semibold tabular-nums text-[var(--ps-text-secondary)]">
                      {group.clientRif
                        ? `RIF · ${group.clientRif}`
                        : "RIF no registrado"}
                    </p>
                    <Badge
                      variant={
                        isOverdue ? "danger" : isDueSoon ? "warning" : "info"
                      }
                      className="shrink-0"
                    >
                      {isOverdue ? "Vencida" : isDueSoon ? "Por vencer" : "Al día"}
                    </Badge>
                  </div>

                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)]/80 bg-[var(--ps-surface-subtle)]/65 px-3 py-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums text-[var(--ps-text)]">
                      <FileText
                        className="h-3.5 w-3.5 shrink-0 text-[var(--ps-teal-700)]"
                        aria-hidden="true"
                      />
                      {group.openNotesCount}{" "}
                      {group.openNotesCount === 1 ? "nota abierta" : "notas abiertas"}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 font-medium tabular-nums ${
                        isOverdue
                          ? "text-[var(--ps-danger-text)]"
                          : isDueSoon
                            ? "text-[var(--ps-warn-text)]"
                            : "text-[var(--ps-text-secondary)]"
                      }`}
                    >
                      <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {formatDateVe(group.earliestDueDate)} · {dueLabel}
                    </span>
                  </div>

                  <div className="mt-auto space-y-3 pt-3.5">
                    <DualBalanceChoice
                      compact
                      divisas={group.totalPendingDivisas}
                      refAmount={group.totalPendingRef}
                      bcvRate={activeRateValue}
                    />

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={canCreatePayment ? "primary" : "outline"}
                        className="flex-1"
                        onClick={() => setSelectedClientKey(group.key)}
                      >
                        {canCreatePayment ? (
                          <>
                            <Wallet className="h-4 w-4" aria-hidden="true" />
                            <span>Cobrar cuenta</span>
                          </>
                        ) : (
                          <>
                            <Eye className="h-4 w-4" aria-hidden="true" />
                            <span>Ver cuenta</span>
                          </>
                        )}
                      </Button>

                      <IconActionButton
                        label={`Enviar recordatorio de cobro por WhatsApp a ${group.clientName}`}
                        variant="whatsapp"
                        tooltipLabel="Recordatorio WhatsApp"
                        tooltipPosition="left"
                        onClick={() => handleSendReminder(group)}
                      >
                        <MessageCircle className="h-4 w-4" />
                      </IconActionButton>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <Pagination pagination={initialData.pagination} itemLabel="clientes con deuda" />
      </div>

      {selectedGroup ? (
        <ClientCollectionModal
          key={selectedGroup.key}
          group={selectedGroup}
          canCreatePayment={canCreatePayment}
          bcvIndicator={bcvIndicator}
          onOpenClientDetail={(clientId) => {
            setReturnToCollectionKey(selectedGroup.key);
            setSelectedClientKey(null);
            setDetailClientId(clientId);
          }}
          onClose={() => setSelectedClientKey(null)}
          onPaid={() => router.refresh()}
        />
      ) : null}

      <ClientDetailModal
        clientId={detailClientId}
        canManage={userRole === "admin"}
        canCreatePayment={canCreatePayment}
        bcvRate={activeRateValue}
        bcvIndicator={bcvIndicator}
        backLabel={returnToCollectionKey ? "Volver a cobrar" : undefined}
        onBack={
          returnToCollectionKey
            ? () => {
                const key = returnToCollectionKey;
                setDetailClientId(null);
                setReturnToCollectionKey(null);
                setSelectedClientKey(key);
              }
            : undefined
        }
        onClose={() => {
          setDetailClientId(null);
          setReturnToCollectionKey(null);
        }}
        onEdit={(client) => {
          setDetailClientId(null);
          setEditingClient(client);
        }}
      />

      <ClientFormModal
        open={Boolean(editingClient)}
        client={editingClient}
        onClose={() => setEditingClient(null)}
        onSaved={() => {
          setEditingClient(null);
          router.refresh();
        }}
      />

      <WhatsAppPhoneModal
        open={Boolean(whatsappTarget)}
        clientName={whatsappTarget?.clientName ?? ""}
        initialPhone={
          whatsappTarget
            ? (phoneOverrides[whatsappTarget.key] ?? whatsappTarget.clientPhone)
            : null
        }
        onClose={() => setWhatsappTarget(null)}
        onConfirm={(normalizedPhone) => {
          if (!whatsappTarget) return;
          setPhoneOverrides((prev) => ({
            ...prev,
            [whatsappTarget.key]: normalizedPhone,
          }));
          handleSendReminder(whatsappTarget, normalizedPhone);
          setWhatsappTarget(null);
        }}
      />
    </AppShell>
  );
}
