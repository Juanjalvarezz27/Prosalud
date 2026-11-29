"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, RefreshCw, Search } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  DataTable,
  Input,
  Pagination,
  Select,
  Skeleton,
  SkeletonField,
  SkeletonPagination,
  SkeletonTable,
  type DataTableColumn,
} from "@/src/components/ui";
import { useUrlSearchFilters } from "@/src/hooks/use-url-filters";
import {
  BCV_SOURCE_LABELS,
  formatBcvIsoDateVe,
  formatBcvValueLabel,
  getBcvSourceLabel,
  getBcvSourceVariant,
  type BcvIndicatorData,
} from "@/src/lib/bcv/labels";
import type { BcvRateHistoryItem, BcvRateListResponse } from "@/src/lib/bcv/queries";
import { formatDateTimeVe } from "@/src/lib/dates";
import { notify } from "@/src/lib/notify";
import { ManualRateModal } from "./manual-rate-modal";

export interface BcvRatesListProps {
  initialData: BcvRateListResponse;
  indicator: BcvIndicatorData;
  isAdmin: boolean;
}

const SOURCE_OPTIONS = [
  { value: "", label: "Todas las fuentes" },
  ...Object.entries(BCV_SOURCE_LABELS).map(([value, label]) => ({
    value,
    label,
  })),
];

const BCV_COLUMNS: Array<DataTableColumn<BcvRateHistoryItem>> = [
  {
    key: "value",
    header: "Valor (Bs/$)",
    cellClassName: "ps-tabular font-semibold text-[var(--ps-text)] whitespace-nowrap",
    render: (row) => formatBcvValueLabel(row.value),
  },
  {
    key: "effectiveDate",
    header: "Fecha valor",
    cellClassName: "ps-tabular whitespace-nowrap text-sm text-[var(--ps-text)]",
    render: (row) => formatBcvIsoDateVe(row.effectiveDate),
  },
  {
    key: "source",
    header: "Fuente",
    render: (row) => (
      <Badge variant={getBcvSourceVariant(row.source)}>
        {getBcvSourceLabel(row.source)}
      </Badge>
    ),
  },
  {
    key: "createdByName",
    header: "Autor",
    cellClassName: "text-sm text-[var(--ps-text)]",
    render: (row) => row.createdByName ?? "Sistema",
  },
  {
    key: "createdAt",
    header: "Registrada",
    cellClassName: "ps-tabular whitespace-nowrap text-xs text-[var(--ps-text-secondary)]",
    render: (row) => formatDateTimeVe(row.createdAt),
  },
];

export function BcvRatesSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando tasas BCV" className="space-y-5">
      <Card layer={2} padding="lg">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Skeleton className="h-3 w-28" />
              <Skeleton rounded="full" className="h-6 w-24" />
            </div>
            <Skeleton className="h-9 w-40" />
            <Skeleton className="h-4 w-64 max-w-full" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Skeleton rounded="full" className="h-10 w-36" />
            <Skeleton rounded="full" className="h-10 w-40" />
          </div>
        </div>
      </Card>
      <Card layer={1} padding="lg" className="space-y-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <SkeletonField className="md:col-span-8" labelClassName="w-28" />
          <SkeletonField className="md:col-span-4" labelClassName="w-14" />
        </div>
        <SkeletonTable rows={6} columns={5} variant="rate" />
        <SkeletonPagination />
      </Card>
    </div>
  );
}

// Historial paginado inmutable de tasas BCV con filtros en URL y entrada manual para admin (2.5, 2.7)
export function BcvRatesList({
  initialData,
  indicator,
  isAdmin,
}: BcvRatesListProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { query, setQuery, isPending, applyFilter } = useUrlSearchFilters(
    initialData.filters.q
  );
  const [manualOpen, setManualOpen] = React.useState(
    () => isAdmin && searchParams.get("manual") === "1"
  );
  const [syncing, setSyncing] = React.useState(false);

  async function handleSyncNow() {
    if (syncing) return;
    setSyncing(true);
    try {
      const res = await fetch("/api/bcv/active", { method: "POST" });
      const data = (await res.json().catch(() => null)) as {
        indicator?: BcvIndicatorData;
        syncError?: string | null;
        fallbackUsed?: boolean;
      } | null;

      if (res.ok && data?.indicator && !data.indicator.isOutdated) {
        notify.success(
          data.fallbackUsed
            ? `Tasa BCV actualizada desde respaldo: ${data.indicator.formattedValue}`
            : `Tasa BCV actualizada: ${data.indicator.formattedValue}`
        );
      } else {
        notify.warning(
          data?.syncError ??
            "No hay una tasa nueva disponible para la fecha valor actual."
        );
      }
      router.refresh();
    } catch {
      notify.error("No se pudo consultar la fuente automática.");
    } finally {
      setSyncing(false);
    }
  }

  const hasFilters = Boolean(initialData.filters.q || initialData.filters.source);

  return (
    <div className="space-y-5">
      {/* Tarjeta resumen de tasa vigente */}
      <Card layer={2} padding="lg">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ps-text-secondary)]">
                Tasa BCV activa
              </span>
              <Badge
                variant={
                  !indicator.hasRate
                    ? "danger"
                    : indicator.isOutdated
                      ? "warning"
                      : "success"
                }
              >
                {!indicator.hasRate
                  ? "Sin tasa"
                  : indicator.isOutdated
                    ? "Desactualizada"
                    : "Vigente"}
              </Badge>
            </div>
            <p className="text-3xl font-bold tracking-tight text-[var(--ps-text)] ps-tabular">
              {indicator.formattedValue}
            </p>
            <p className="text-xs text-[var(--ps-text-secondary)] sm:text-sm">
              Fecha valor:{" "}
              <span className="font-medium text-[var(--ps-text)] ps-tabular">
                {indicator.formattedDate}
              </span>{" "}
              · Fuente:{" "}
              <span className="font-medium text-[var(--ps-text)]">
                {indicator.sourceLabel}
              </span>
              {indicator.createdByName ? ` · Autor: ${indicator.createdByName}` : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              onClick={handleSyncNow}
              loading={syncing}
              loadingText="Actualizando…"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Actualizar tasa</span>
            </Button>
            {isAdmin && (
              <Button
                variant="primary"
                onClick={() => setManualOpen(true)}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Fijar tasa manual</span>
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Historial paginado */}
      <Card layer={1} padding="lg" className="space-y-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-8">
            <Input
              label="Buscar en historial"
              placeholder="Fecha (YYYY-MM-DD), autor o valor…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              leftIcon={<Search className="h-4 w-4" aria-hidden="true" />}
            />
          </div>
          <div className="md:col-span-4">
            <Select
              label="Fuente"
              value={initialData.filters.source}
              onChange={(e) => applyFilter({ source: e.target.value || null })}
              options={SOURCE_OPTIONS}
            />
          </div>
        </div>

        {isPending ? (
          <SkeletonTable rows={6} columns={5} variant="rate" />
        ) : (
          <DataTable
            data={initialData.items}
            columns={BCV_COLUMNS}
            keyExtractor={(row) => row.id}
            emptyTitle={
              hasFilters
                ? "Sin tasas para esos filtros"
                : "Aún no hay tasas registradas"
            }
            emptyDescription={
              hasFilters
                ? "Ajusta la búsqueda o la fuente para ver el historial."
                : "El sistema registrará automáticamente la tasa BCV o puedes fijarla manualmente."
            }
            emptyAction={
              hasFilters ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setQuery("");
                    applyFilter({ q: null, source: null });
                  }}
                >
                  Limpiar filtros
                </Button>
              ) : undefined
            }
          />
        )}

        <Pagination
          pagination={initialData.pagination}
          itemLabel="tasas"
        />
      </Card>

      {isAdmin && manualOpen && (
        <ManualRateModal
          open={manualOpen}
          onClose={() => setManualOpen(false)}
          defaultEffectiveDate={indicator.targetEffectiveDate}
        />
      )}
    </div>
  );
}
