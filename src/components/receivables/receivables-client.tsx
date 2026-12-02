"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Clock3,
  Eye,
  FileText,
  Search,
  UserCheck,
  Wallet,
} from "lucide-react";
import { AppShell } from "@/src/components/layout/app-shell";
import { ClientCollectionModal } from "@/src/components/receivables/client-collection-modal";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Pagination,
  Select,
  Skeleton,
  SkeletonPagination,
} from "@/src/components/ui";
import { useUrlSearchFilters } from "@/src/hooks/use-url-filters";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import { formatDateVe } from "@/src/lib/dates";
import { formatBs, formatNumberVe } from "@/src/lib/format";
import { convertRefCentsToBsCents, parseCents, parseRate } from "@/src/lib/money";
import type {
  ClientReceivablesResponse,
  ReceivableFilterBucket,
} from "@/src/lib/payments/queries";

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
  const { query, setQuery, isPending, applyFilter } = useUrlSearchFilters(
    initialData.filters.q
  );

  const activeBucket = initialData.filters.bucket;
  const { summary } = initialData;
  const hasOverdue = summary.overdueCount > 0;
  const hasDueSoon = summary.dueSoonCount > 0;

  const rateScaled = React.useMemo(() => {
    if (!bcvIndicator?.hasRate || !bcvIndicator.value) return null;
    try {
      const r = parseRate(bcvIndicator.value);
      return r > 0n ? r : null;
    } catch {
      return null;
    }
  }, [bcvIndicator]);

  const selectedGroup = React.useMemo(
    () => initialData.items.find((g) => g.key === selectedClientKey) ?? null,
    [initialData.items, selectedClientKey]
  );

  return (
    <AppShell
      title="Cobranza"
      subtitle="Cartera de cuentas por cobrar agrupada por cliente y ordenada por vencimiento"
      bcvIndicator={bcvIndicator}
      userName={userName}
      userRole={userRole}
    >
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[var(--ps-text-secondary)]">
                  Total por cobrar ($ ref.)
                </p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-[var(--ps-teal-700)]">
                  ${formatNumberVe(summary.totalReceivableRef)}
                </p>
              </div>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] text-[var(--ps-teal-800)]">
                <Wallet className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>
            <div className="mt-4 flex min-w-0 items-center justify-between gap-2 border-t border-[var(--ps-border)] pt-3 text-xs">
              <span className="min-w-0 truncate text-[var(--ps-text-secondary)]">
                {formatNumberVe(summary.openCount, 0)}{" "}
                {summary.openCount === 1 ? "nota abierta" : "notas abiertas"}
              </span>
              <span className="shrink-0 whitespace-nowrap rounded-full bg-[var(--ps-teal-soft)] px-2.5 py-1 font-semibold text-[var(--ps-teal-800)]">
                Cartera activa
              </span>
            </div>
          </div>

          <div className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[var(--ps-text-secondary)]">
                  Saldo vencido ($ ref.)
                </p>
                <p
                  className={`mt-2 text-2xl font-bold tabular-nums ${
                    hasOverdue
                      ? "text-[var(--ps-danger-text)]"
                      : "text-[var(--ps-green-800)]"
                  }`}
                >
                  ${formatNumberVe(summary.totalOverdueRef)}
                </p>
              </div>
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border ${
                  hasOverdue
                    ? "border-[var(--ps-danger-border)] bg-[var(--ps-danger-bg)] text-[var(--ps-danger-text)]"
                    : "border-[var(--ps-green-border)] bg-[var(--ps-green-soft)] text-[var(--ps-green-800)]"
                }`}
              >
                <Clock3 className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>
            <div className="mt-4 flex min-w-0 items-center justify-between gap-2 border-t border-[var(--ps-border)] pt-3 text-xs">
              <span className="min-w-0 truncate text-[var(--ps-text-secondary)]">
                {formatNumberVe(summary.overdueCount, 0)}{" "}
                {summary.overdueCount === 1 ? "nota vencida" : "notas vencidas"}
              </span>
              <span
                className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 font-semibold ${
                  hasOverdue
                    ? "bg-[var(--ps-danger-bg)] text-[var(--ps-danger-text)]"
                    : "bg-[var(--ps-green-soft)] text-[var(--ps-green-800)]"
                }`}
              >
                {hasOverdue ? "Requiere atención" : "Sin retrasos"}
              </span>
            </div>
          </div>

          <div className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[var(--ps-text-secondary)]">
                  Próximas a vencer
                </p>
                <p
                  className={`mt-2 text-2xl font-bold tabular-nums ${
                    hasDueSoon
                      ? "text-[var(--ps-warn-text)]"
                      : "text-[var(--ps-green-800)]"
                  }`}
                >
                  {formatNumberVe(summary.dueSoonCount, 0)}
                </p>
              </div>
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border ${
                  hasDueSoon
                    ? "border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)] text-[var(--ps-warn-text)]"
                    : "border-[var(--ps-green-border)] bg-[var(--ps-green-soft)] text-[var(--ps-green-800)]"
                }`}
              >
                <CalendarDays className="h-5 w-5" aria-hidden="true" />
              </span>
            </div>
            <div className="mt-4 flex min-w-0 items-center justify-between gap-2 border-t border-[var(--ps-border)] pt-3 text-xs">
              <span className="min-w-0 truncate text-[var(--ps-text-secondary)]">
                Próximos 3 días
              </span>
              <span
                className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 font-semibold ${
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
          className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-3 shadow-xs sm:p-4"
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
              const totalRefCents = parseCents(group.totalPendingRef.toFixed(2));
              const totalBsCents = rateScaled
                ? convertRefCentsToBsCents(totalRefCents, rateScaled)
                : null;
              const notesPreview = group.notes
                .slice(0, 3)
                .map((n) => `N° ${n.noteNumber}`)
                .join(", ");

              return (
                <article
                  key={group.key}
                  className="relative flex h-full flex-col overflow-hidden rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-4 shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-[var(--ps-teal-border)] hover:shadow-md"
                >
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 top-0 h-1 ${
                      isOverdue
                        ? "bg-[var(--ps-danger-text)]"
                        : isDueSoon
                          ? "bg-[var(--ps-warn-text)]"
                          : "bg-[var(--ps-teal-600)]"
                    }`}
                  />

                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] text-[var(--ps-teal-800)]">
                      <UserCheck className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="flex min-h-[2.625rem] min-w-0 flex-1 items-center">
                      {group.clientId ? (
                        <Link
                          href={`/clientes/${group.clientId}`}
                          className="block text-[15px] font-bold leading-snug text-[var(--ps-text)] transition-colors hover:text-[var(--ps-teal-700)] hover:underline"
                        >
                          {group.clientName}
                        </Link>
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

                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <div className="rounded-[var(--ps-radius-md)] bg-[var(--ps-surface-subtle)] p-3">
                      <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                        Notas abiertas
                      </p>
                      <p className="mt-1.5 flex items-center gap-1.5 text-sm font-bold tabular-nums text-[var(--ps-text)]">
                        <FileText
                          className="h-3.5 w-3.5 shrink-0 text-[var(--ps-teal-700)]"
                          aria-hidden="true"
                        />
                        {group.openNotesCount}{" "}
                        {group.openNotesCount === 1 ? "nota" : "notas"}
                      </p>
                      <p className="mt-1 truncate text-[11px] text-[var(--ps-text-secondary)]">
                        {notesPreview}
                        {group.openNotesCount > 3 ? "…" : ""}
                      </p>
                    </div>

                    <div
                      className={`rounded-[var(--ps-radius-md)] border p-3 ${
                        isOverdue
                          ? "border-[var(--ps-danger-border)] bg-[var(--ps-danger-bg)]"
                          : isDueSoon
                            ? "border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)]"
                            : "border-[var(--ps-border)] bg-white"
                      }`}
                    >
                      <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                        Próximo vencimiento
                      </p>
                      <p
                        className={`mt-1.5 flex items-center gap-1.5 text-xs font-semibold tabular-nums ${
                          isOverdue
                            ? "text-[var(--ps-danger-text)]"
                            : isDueSoon
                              ? "text-[var(--ps-warn-text)]"
                              : "text-[var(--ps-text)]"
                        }`}
                      >
                        <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {formatDateVe(group.earliestDueDate)}
                      </p>
                      <p
                        className={`mt-1 text-[11px] font-medium ${
                          isOverdue
                            ? "text-[var(--ps-danger-text)]"
                            : isDueSoon
                              ? "text-[var(--ps-warn-text)]"
                              : "text-[var(--ps-text-secondary)]"
                        }`}
                      >
                        {dueLabel}
                      </p>
                    </div>
                  </div>

                  <div className="mt-auto space-y-3 pt-4">
                    <div className="grid grid-cols-2 gap-2 tabular-nums">
                      <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-green-border)]/70 bg-[var(--ps-green-soft)]/45 p-3">
                        <p className="text-[11px] font-medium text-[var(--ps-green-800)]">
                          En divisas ($)
                        </p>
                        <p className="mt-1 text-lg font-bold leading-tight text-[var(--ps-green-800)]">
                          ${formatNumberVe(group.totalPendingDivisas)}
                        </p>
                      </div>

                      <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-teal-border)]/70 bg-[var(--ps-teal-soft)]/45 p-3">
                        <p className="text-[11px] font-medium text-[var(--ps-teal-800)]">
                          Referencial · BCV
                        </p>
                        <p className="mt-1 text-base font-bold leading-tight text-[var(--ps-teal-800)]">
                          {totalBsCents !== null
                            ? formatBs(totalBsCents)
                            : `$${formatNumberVe(group.totalPendingRef)} ref.`}
                        </p>
                        <p className="mt-0.5 text-[11px] font-medium text-[var(--ps-text-secondary)]">
                          ${formatNumberVe(group.totalPendingRef)} ref.
                        </p>
                      </div>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant={canCreatePayment ? "primary" : "outline"}
                      className="w-full"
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
          onClose={() => setSelectedClientKey(null)}
          onPaid={() => router.refresh()}
        />
      ) : null}
    </AppShell>
  );
}
