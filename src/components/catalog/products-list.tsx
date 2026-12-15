"use client";

import * as React from "react";
import { Eye, Package, Pencil, Plus, Search } from "lucide-react";
import {
  Badge,
  Button,
  EmptyState,
  IconActionButton,
  Input,
  Pagination,
  Select,
  Skeleton,
  SkeletonPagination,
} from "@/src/components/ui";
import { useUrlSearchFilters } from "@/src/hooks/use-url-filters";
import { formatNumberVe, formatUsd } from "@/src/lib/format";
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
import { ProductDetailModal } from "./product-detail-modal";
import { ProductFormModal } from "./product-form-modal";

export interface ProductsListProps {
  initialData: ProductListResponse;
  canManage?: boolean;
}

const PRICE_STATUS_OPTIONS = [
  { value: "", label: "Todos los precios" },
  ...Object.entries(PRICE_STATUS_LABELS).map(([value, label]) => ({
    value,
    label,
  })),
  { value: "SIN_FORANEO", label: "Sin precio foráneo" },
  { value: "CON_FORANEO", label: "Con precio foráneo" },
];

const STATUS_OPTIONS = [
  { value: "active", label: "Solo activos" },
  { value: "inactive", label: "Solo inactivos" },
  { value: "all", label: "Todos" },
];

function formatOptionalUsd(value: string | null): string {
  return value ? formatUsd(parseCents(value)) : "—";
}

function ProductCardsSkeleton() {
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 6 }, (_, index) => (
        <div
          key={index}
          className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-4 shadow-xs"
        >
          <div className="flex items-start gap-3">
            <Skeleton rounded="lg" className="h-10 w-10 shrink-0" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <Skeleton rounded="full" className="h-6 w-20 shrink-0" />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[var(--ps-border)] pt-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ProductsListSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando productos" className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton className="h-12 w-52" />
        <Skeleton className="h-11 w-full sm:max-w-sm" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
      </div>
      <ProductCardsSkeleton />
      <SkeletonPagination />
    </div>
  );
}

export function ProductsList({
  initialData,
  canManage = false,
}: ProductsListProps) {
  const { query, setQuery, isPending, applyFilter, refresh } =
    useUrlSearchFilters(initialData.filters.q);
  const [detailProductId, setDetailProductId] =
    React.useState<string | null>(null);
  const [editingProduct, setEditingProduct] =
    React.useState<ProductListItem | null>(null);

  const renderProductCard = React.useCallback(
    (product: ProductListItem) => (
      <article
        key={product.id}
        className="relative rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-3.5 shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--ps-green-border)] hover:shadow-md"
      >
        <button
          type="button"
          aria-label={`Ver detalle del producto ${product.description}`}
          onClick={() => setDetailProductId(product.id)}
          className="absolute inset-0 z-0 cursor-pointer rounded-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ps-teal-700)]"
        />
        <div className="pointer-events-none relative z-10 flex flex-col gap-2.5">
          <div className="flex items-start gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)] text-[var(--ps-green-800)]">
              <Package className="h-4 w-4" />
            </span>

            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-sm font-semibold leading-5 text-[var(--ps-text)]">
                {product.description}
              </p>
              <p className="mt-0.5 truncate text-xs font-medium text-[var(--ps-text-secondary)]">
                {product.categoryName}
                {!product.isActive ? " · Inactivo" : ""}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 border-t border-[var(--ps-border)] pt-2.5">
            <div className="rounded-[var(--ps-radius-sm)] border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)]/65 px-2 py-2 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ps-green-800)]">
                Divisas
              </p>
              <p className="ps-tabular mt-0.5 text-sm font-bold text-[var(--ps-green-800)]">
                {formatOptionalUsd(product.priceDivisas)}
              </p>
            </div>
            <div className="rounded-[var(--ps-radius-sm)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/65 px-2 py-2 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ps-teal-700)]">
                Ref.
              </p>
              <p className="ps-tabular mt-0.5 text-sm font-bold text-[var(--ps-teal-700)]">
                {formatOptionalUsd(product.priceReferencial)}
              </p>
            </div>
            <div className="rounded-[var(--ps-radius-sm)] border border-indigo-200 bg-indigo-50/65 px-2 py-2 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                Foráneo
              </p>
              <p className="ps-tabular mt-0.5 text-sm font-bold text-indigo-700">
                {formatOptionalUsd(product.priceReferencialForaneo)}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-[var(--ps-border)] pt-2.5">
            <Badge
              variant={getPriceStatusVariant(product.priceStatus)}
              className="shrink-0"
            >
              {getPriceStatusLabel(product.priceStatus)}
            </Badge>
            <div className="pointer-events-auto flex items-center gap-1">
              <IconActionButton
                label={`Ver ficha de ${product.description}`}
                tooltipLabel="Ver ficha"
                tooltipPosition="top"
                onClick={() => setDetailProductId(product.id)}
              >
                <Eye className="h-4 w-4" />
              </IconActionButton>
              {canManage ? (
                <IconActionButton
                  label={`Editar ${product.description}`}
                  tooltipLabel="Editar"
                  tooltipPosition="top"
                  onClick={() => setEditingProduct(product)}
                >
                  <Pencil className="h-4 w-4" />
                </IconActionButton>
              ) : null}
            </div>
          </div>
        </div>
      </article>
    ),
    [canManage]
  );

  const categoryOptions = React.useMemo(
    () => [
      { value: "", label: "Todas las categorías" },
      ...initialData.categories.map((category) => ({
        value: category.id,
        label: category.isActive
          ? category.name
          : `${category.name} (Inactiva)`,
      })),
    ],
    [initialData.categories]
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

  const hasFilters = Boolean(
    initialData.filters.q ||
      initialData.filters.categoryId ||
      initialData.filters.priceStatus ||
      initialData.filters.status !== "active"
  );

  return (
    <div className="space-y-4">
      <section
        aria-label="Filtros del catálogo de productos"
        className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-3 shadow-xs"
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1.35fr)_minmax(0,0.9fr)_minmax(0,0.85fr)]">
          <Input
            label="Buscar producto"
            aria-label="Buscar productos por descripción o categoría"
            placeholder="Descripción o categoría…"
            surface="white"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
          <Select
            label="Categoría"
            value={initialData.filters.categoryId}
            onChange={(event) => applyFilter({ categoryId: event.target.value || null })}
            options={categoryOptions}
            searchable
          />
          <Select
            label="Precio"
            value={initialData.filters.priceStatus}
            onChange={(event) => applyFilter({ priceStatus: event.target.value || null })}
            options={PRICE_STATUS_OPTIONS}
          />
          <Select
            label="Estado"
            value={initialData.filters.status}
            onChange={(event) =>
              applyFilter({
                status:
                  event.target.value === "active" ? null : event.target.value,
              })
            }
            options={STATUS_OPTIONS}
          />
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            {hasFilters ? (
              <Button variant="ghost" size="sm" onClick={handleResetFilters}>
                Limpiar filtros
              </Button>
            ) : null}
          </div>
          <p className="text-xs text-[var(--ps-text-secondary)]">
            {formatNumberVe(initialData.pagination.total, 0)}{" "}
            {initialData.pagination.total === 1
              ? "producto encontrado"
              : "productos encontrados"}
          </p>
        </div>
      </section>

      {isPending ? (
        <ProductCardsSkeleton />
      ) : initialData.items.length === 0 ? (
        <EmptyState
          title="No hay productos registrados"
          description={
            initialData.filters.q ||
            initialData.filters.categoryId ||
            initialData.filters.priceStatus ||
            initialData.filters.status !== "active"
              ? "Prueba con otra búsqueda o ajusta los filtros seleccionados."
              : "Crea el primer producto para comenzar el catálogo."
          }
          action={
            canManage ? (
              <Button
                type="button"
                variant="primary"
                onClick={() => {
                  document
                    .querySelector<HTMLButtonElement>(
                      "[data-action='new-product']"
                    )
                    ?.click();
                }}
              >
                <Plus className="h-4 w-4" />
                Nuevo producto
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {initialData.items.map((product) => renderProductCard(product))}
        </div>
      )}

      <Pagination pagination={initialData.pagination} itemLabel="productos" />

      <ProductDetailModal
        productId={detailProductId}
        onClose={() => setDetailProductId(null)}
        canManage={canManage}
        categories={initialData.categories}
        onProductChanged={refresh}
      />

      {canManage ? (
        <ProductFormModal
          open={Boolean(editingProduct)}
          product={editingProduct}
          categories={initialData.categories}
          onClose={() => setEditingProduct(null)}
          onSaved={() => {
            setEditingProduct(null);
            refresh();
          }}
        />
      ) : null}
    </div>
  );
}
