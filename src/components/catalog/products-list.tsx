"use client";

import * as React from "react";
import Link from "next/link";
import { Eye, Package, Search } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  DataTable,
  Input,
  Pagination,
  Select,
  SkeletonTable,
  SkeletonText,
  type DataTableColumn,
} from "@/src/components/ui";
import { useUrlSearchFilters } from "@/src/hooks/use-url-filters";
import { formatUsd } from "@/src/lib/format";
import { parseCents } from "@/src/lib/money";
import {
  getPriceStatusLabel,
  getPriceStatusVariant,
  PRICE_STATUS_LABELS,
} from "@/src/lib/catalog/labels";
import type {
  ProductListItem,
  ProductListResponse,
} from "@/src/lib/catalog/queries";

export interface ProductsListProps {
  initialData: ProductListResponse;
}

function formatOptionalUsd(value: string | null): string {
  if (!value) return "—";
  return formatUsd(parseCents(value));
}

const PRICE_STATUS_OPTIONS = [
  { value: "", label: "Todos los precios" },
  ...Object.entries(PRICE_STATUS_LABELS).map(([value, label]) => ({
    value,
    label,
  })),
];

const STATUS_OPTIONS = [
  { value: "active", label: "Solo activos" },
  { value: "inactive", label: "Solo inactivos" },
  { value: "all", label: "Todos" },
];

const PRODUCT_COLUMNS: Array<DataTableColumn<ProductListItem>> = [
  {
    key: "description",
    header: "Producto",
    render: (row) => (
      <div className="flex flex-col gap-0.5">
        <Link
          href={`/productos/${row.id}`}
          className="font-medium text-[var(--ps-text)] hover:text-[var(--ps-accent)] hover:underline"
        >
          {row.description}
        </Link>
        {!row.isActive ? (
          <span className="text-xs text-[var(--ps-text-secondary)]">Inactivo</span>
        ) : null}
      </div>
    ),
  },
  {
    key: "categoryName",
    header: "Categoría",
    cellClassName: "text-sm text-[var(--ps-text-secondary)]",
    render: (row) => row.categoryName,
  },
  {
    key: "priceDivisas",
    header: "PVP Divisas",
    align: "right",
    cellClassName: "ps-tabular whitespace-nowrap font-medium text-[var(--ps-text)]",
    render: (row) => formatOptionalUsd(row.priceDivisas),
  },
  {
    key: "priceReferencial",
    header: "PVP Referencial",
    align: "right",
    cellClassName: "ps-tabular whitespace-nowrap font-medium text-[var(--ps-text)]",
    render: (row) => formatOptionalUsd(row.priceReferencial),
  },
  {
    key: "priceStatus",
    header: "Estado",
    render: (row) => (
      <Badge variant={getPriceStatusVariant(row.priceStatus)}>
        {getPriceStatusLabel(row.priceStatus)}
      </Badge>
    ),
  },
  {
    key: "actions",
    header: "",
    align: "right",
    render: (row) => (
      <Link
        href={`/productos/${row.id}`}
        aria-label={`Ver detalle de ${row.description}`}
        className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--ps-text-secondary)] transition hover:bg-[var(--ps-surface-subtle)] hover:text-[var(--ps-text)]"
      >
        <Eye className="h-4 w-4" aria-hidden="true" />
      </Link>
    ),
  },
];

export function ProductsListSkeleton() {
  return (
    <Card layer={1} padding="lg" className="space-y-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="md:col-span-5">
          <SkeletonText lines={1} />
        </div>
        <div className="md:col-span-3">
          <SkeletonText lines={1} />
        </div>
        <div className="md:col-span-2">
          <SkeletonText lines={1} />
        </div>
        <div className="md:col-span-2">
          <SkeletonText lines={1} />
        </div>
      </div>
      <SkeletonTable rows={8} columns={5} />
    </Card>
  );
}

// Listado paginado en servidor con búsqueda instantánea y tarjetas en móvil (3.2)
export function ProductsList({ initialData }: ProductsListProps) {
  const { query, setQuery, isPending, applyFilter } = useUrlSearchFilters(
    initialData.filters.q
  );

  const handleResetFilters = () => {
    setQuery("");
    applyFilter({
      q: null,
      categoryId: null,
      priceStatus: null,
      status: null,
    });
  };

  const categoryOptions = React.useMemo(
    () => [
      { value: "", label: "Todas las categorías" },
      ...initialData.categories.map((cat) => ({
        value: cat.id,
        label: cat.isActive ? cat.name : `${cat.name} (Inactiva)`,
      })),
    ],
    [initialData.categories]
  );

  const hasFilters = Boolean(
    initialData.filters.q ||
      initialData.filters.categoryId ||
      initialData.filters.priceStatus ||
      initialData.filters.status !== "active"
  );

  return (
    <Card layer={1} padding="lg" className="space-y-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="md:col-span-5">
          <Input
            label="Buscar producto"
            placeholder="Descripción o categoría…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
        </div>
        <div className="md:col-span-3">
          <Select
            label="Categoría"
            value={initialData.filters.categoryId}
            onChange={(e) => applyFilter({ categoryId: e.target.value || null })}
            options={categoryOptions}
          />
        </div>
        <div className="md:col-span-2">
          <Select
            label="Precio"
            value={initialData.filters.priceStatus}
            onChange={(e) => applyFilter({ priceStatus: e.target.value || null })}
            options={PRICE_STATUS_OPTIONS}
          />
        </div>
        <div className="md:col-span-2">
          <Select
            label="Estado"
            value={initialData.filters.status}
            onChange={(e) =>
              applyFilter({ status: e.target.value === "active" ? null : e.target.value })
            }
            options={STATUS_OPTIONS}
          />
        </div>
      </div>

      {hasFilters ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ps-text-secondary)]">
          <span>
            {initialData.pagination.total} producto
            {initialData.pagination.total === 1 ? "" : "s"} encontrado
            {initialData.pagination.total === 1 ? "" : "s"}
          </span>
          <Button variant="ghost" size="sm" onClick={handleResetFilters}>
            Limpiar filtros
          </Button>
        </div>
      ) : null}

      {isPending ? (
        <SkeletonTable rows={6} columns={5} />
      ) : (
        <DataTable
          data={initialData.items}
          columns={PRODUCT_COLUMNS}
          keyExtractor={(row) => row.id}
          emptyTitle="Sin productos para mostrar"
          emptyDescription={
            hasFilters
              ? "No hay productos que coincidan con los filtros seleccionados."
              : "Aún no hay productos registrados en el catálogo."
          }
          renderMobileCard={(row) => (
            <Link
              href={`/productos/${row.id}`}
              className="ps-pressable block rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white p-3.5 transition hover:border-[var(--ps-accent)]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[var(--ps-text)]">
                    {row.description}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--ps-text-secondary)]">
                    <Package className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{row.categoryName}</span>
                    {!row.isActive ? <span>· Inactivo</span> : null}
                  </p>
                </div>
                <Badge variant={getPriceStatusVariant(row.priceStatus)}>
                  {getPriceStatusLabel(row.priceStatus)}
                </Badge>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--ps-border)] pt-2.5 text-xs">
                <div>
                  <span className="block text-[var(--ps-text-secondary)]">
                    PVP Divisas
                  </span>
                  <span className="ps-tabular font-semibold text-[var(--ps-text)]">
                    {formatOptionalUsd(row.priceDivisas)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="block text-[var(--ps-text-secondary)]">
                    PVP Referencial
                  </span>
                  <span className="ps-tabular font-semibold text-[var(--ps-text)]">
                    {formatOptionalUsd(row.priceReferencial)}
                  </span>
                </div>
              </div>
            </Link>
          )}
        />
      )}

      <Pagination pagination={initialData.pagination} itemLabel="productos" />
    </Card>
  );
}
