"use client";

import * as React from "react";
import { History, Search } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  DataTable,
  Input,
  Pagination,
  Select,
  SkeletonField,
  SkeletonPagination,
  SkeletonTable,
  type DataTableColumn,
} from "@/src/components/ui";
import { formatDateTimeVe } from "@/src/lib/dates";
import {
  AUDIT_ACTION_LABELS,
  getAuditActionLabel,
  getAuditActionVariant,
} from "@/src/lib/audit/labels";
import { useUrlSearchFilters } from "@/src/hooks/use-url-filters";
import type { AuditListResponse, AuditLogItem } from "@/src/lib/audit/queries";

export interface AuditListProps {
  initialData: AuditListResponse;
}

const AUDIT_COLUMNS: Array<DataTableColumn<AuditLogItem>> = [
  {
    key: "createdAt",
    header: "Fecha y hora",
    cellClassName: "ps-tabular whitespace-nowrap text-xs text-[var(--ps-text-secondary)]",
    render: (row) => formatDateTimeVe(row.createdAt),
  },
  {
    key: "action",
    header: "Acción",
    render: (row) => (
      <Badge variant={getAuditActionVariant(row.action)}>
        {getAuditActionLabel(row.action)}
      </Badge>
    ),
  },
  {
    key: "actorName",
    header: "Usuario",
    cellClassName: "font-medium text-[var(--ps-text)]",
    render: (row) => row.actorName,
  },
  {
    key: "detail",
    header: "Detalle",
    cellClassName: "text-sm text-[var(--ps-text)]",
    render: (row) => row.detail,
  },
];

const ACTION_OPTIONS = [
  { value: "", label: "Todas las acciones" },
  ...Object.entries(AUDIT_ACTION_LABELS).map(([value, label]) => ({
    value,
    label,
  })),
];

export function AuditListSkeleton() {
  return (
    <Card layer={1} padding="lg" className="space-y-4" aria-busy="true" aria-label="Cargando auditoría">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <SkeletonField className="md:col-span-8" labelClassName="w-32" />
        <SkeletonField className="md:col-span-4" labelClassName="w-28" />
      </div>
      <SkeletonTable rows={5} columns={4} variant="audit" />
      <SkeletonPagination />
    </Card>
  );
}

// Vista paginada de auditoría con filtros en URL (solo administrador)
export function AuditList({ initialData }: AuditListProps) {
  const { query, setQuery, isPending, applyFilter } = useUrlSearchFilters(
    initialData.filters.q
  );

  const hasFilters = Boolean(initialData.filters.q || initialData.filters.action);

  return (
    <Card layer={1} padding="lg" className="space-y-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="md:col-span-8">
          <Input
            label="Buscar en auditoría"
            placeholder="Usuario o detalle de la acción…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            leftIcon={<Search className="h-4 w-4" aria-hidden="true" />}
          />
        </div>
        <div className="md:col-span-4">
          <Select
            label="Tipo de acción"
            value={initialData.filters.action}
            onChange={(e) => applyFilter({ action: e.target.value || null })}
            options={ACTION_OPTIONS}
          />
        </div>
      </div>

      {isPending ? (
        <SkeletonTable rows={5} columns={4} variant="audit" />
      ) : (
        <DataTable
          data={initialData.items}
          columns={AUDIT_COLUMNS}
          keyExtractor={(row) => row.id}
          emptyTitle="Sin registros de auditoría"
          emptyDescription={
            hasFilters
              ? "No hay eventos que coincidan con los filtros aplicados."
              : "Las acciones sensibles del sistema aparecerán registradas aquí."
          }
          emptyAction={
            hasFilters ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setQuery("");
                  applyFilter({ q: null, action: null });
                }}
              >
                Limpiar filtros
              </Button>
            ) : undefined
          }
          renderMobileCard={(row) => (
            <div className="ps-layer-1 space-y-2 rounded-[var(--ps-radius-lg)] p-4">
              <div className="flex items-center justify-between gap-2">
                <Badge variant={getAuditActionVariant(row.action)}>
                  {getAuditActionLabel(row.action)}
                </Badge>
                <span className="inline-flex items-center gap-1 text-xs text-[var(--ps-text-secondary)] ps-tabular">
                  <History className="h-3.5 w-3.5" aria-hidden="true" />
                  {formatDateTimeVe(row.createdAt)}
                </span>
              </div>
              <p className="text-sm text-[var(--ps-text)]">{row.detail}</p>
              <p className="text-xs font-medium text-[var(--ps-text-secondary)]">
                Por: {row.actorName}
              </p>
            </div>
          )}
        />
      )}

      <Pagination pagination={initialData.pagination} itemLabel="eventos" />
    </Card>
  );
}
