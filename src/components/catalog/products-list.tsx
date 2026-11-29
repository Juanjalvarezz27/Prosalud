"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  FlaskConical,
  Package,
  Search,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  Input,
  Pagination,
  Select,
  Skeleton,
  SkeletonField,
  SkeletonTable,
  type DataTableColumn,
} from "@/src/components/ui";
import { useUrlSearchFilters } from "@/src/hooks/use-url-filters";
import { formatUsd } from "@/src/lib/format";
import { parseCents } from "@/src/lib/money";
import { notify } from "@/src/lib/notify";
import {
  getPriceStatusLabel,
  getPriceStatusVariant,
  PRICE_STATUS_LABELS,
} from "@/src/lib/catalog/labels";
import type {
  ProductCategoryGroupsResponse,
  ProductListItem,
  ProductListResponse,
} from "@/src/lib/catalog/queries";
import { ProductDetailModal } from "./product-detail-modal";

export interface ProductsListProps {
  initialData: ProductCategoryGroupsResponse;
  canManage?: boolean;
}

const PRODUCTS_PER_CATEGORY_PAGE = 30;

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
        <span className="font-medium text-[var(--ps-text)]">
          {row.description}
        </span>
        {!row.isActive ? (
          <span className="text-xs text-[var(--ps-text-secondary)]">Inactivo</span>
        ) : null}
      </div>
    ),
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
    align: "center",
    headerClassName: "w-[180px]",
    cellClassName: "w-[180px] whitespace-nowrap",
    render: (row) => (
      <Badge variant={getPriceStatusVariant(row.priceStatus)}>
        {getPriceStatusLabel(row.priceStatus)}
      </Badge>
    ),
  },
];

function buildProductColumns(params: {
  onViewDetail: (row: ProductListItem) => void;
}): Array<DataTableColumn<ProductListItem>> {
  return PRODUCT_COLUMNS.map((column) =>
    column.key === "description"
      ? {
          ...column,
          render: (row: ProductListItem) => (
            <div className="flex flex-col gap-0.5">
              <button
                type="button"
                onClick={() => params.onViewDetail(row)}
                className="cursor-pointer text-left font-medium text-[var(--ps-text)] hover:text-[var(--ps-accent)] hover:underline"
              >
                {row.description}
              </button>
              {!row.isActive ? (
                <span className="text-xs text-[var(--ps-text-secondary)]">
                  Inactivo
                </span>
              ) : null}
            </div>
          ),
        }
      : column
  );
}

export function ProductsListSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando productos" className="space-y-4">
      <Card
        layer={1}
        padding="lg"
        className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-center gap-3">
          <Skeleton rounded="lg" className="h-10 w-10 shrink-0 sm:h-12 sm:w-12" />
          <div className="space-y-2">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-4 w-64 max-w-full" />
          </div>
        </div>
        <div className="grid gap-2 sm:flex sm:flex-wrap">
          <Skeleton rounded="full" className="h-9 w-full sm:w-36" />
          <Skeleton rounded="full" className="h-9 w-full sm:w-44" />
          <Skeleton rounded="full" className="h-9 w-full sm:w-36" />
        </div>
      </Card>
      <Card layer={1} padding="lg" className="space-y-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <SkeletonField className="md:col-span-4" labelClassName="w-28" />
          <SkeletonField className="md:col-span-3" labelClassName="w-20" />
          <SkeletonField className="md:col-span-3" labelClassName="w-16" />
          <SkeletonField className="md:col-span-2" labelClassName="w-16" />
        </div>
        <div className="space-y-2.5">
          {[0, 1, 2, 3].map((item) => (
            <div
              key={item}
              className="flex items-center justify-between gap-3 rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white px-4 py-4"
            >
              <div className="flex min-w-0 items-center gap-3">
                <Skeleton rounded="lg" className="h-9 w-9 shrink-0" />
                <div className="space-y-2">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-3 w-20" />
                </div>
              </div>
              <Skeleton rounded="full" className="h-6 w-6 shrink-0" />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

// Listado por categoría con paginación independiente y búsqueda instantánea (3.2)
export function ProductsList({
  initialData,
  canManage = false,
}: ProductsListProps) {
  const router = useRouter();
  const { query, setQuery, isPending, applyFilter } = useUrlSearchFilters(
    initialData.filters.q
  );
  const [detailProductId, setDetailProductId] = React.useState<string | null>(
    null
  );
  const [expandedCategoryIds, setExpandedCategoryIds] = React.useState<
    Set<string>
  >(() => new Set());
  const [pageByCategory, setPageByCategory] = React.useState<
    Record<string, number>
  >({});
  const [productPages, setProductPages] = React.useState<
    Record<string, ProductListResponse>
  >({});
  const [loadingPageKeys, setLoadingPageKeys] = React.useState<Set<string>>(
    () => new Set()
  );
  const [pageErrors, setPageErrors] = React.useState<Record<string, string>>(
    {}
  );
  const filterKey = JSON.stringify(initialData.filters);

  const columns = React.useMemo(
    () =>
      buildProductColumns({
        onViewDetail: (row) => setDetailProductId(row.id),
      }),
    []
  );

  const getCategoryPageKey = (categoryId: string, page: number) =>
    `${filterKey}:${categoryId}:${page}`;
  const getCategoryStateKey = (categoryId: string) =>
    `${filterKey}:${categoryId}`;

  const loadCategoryPage = async (categoryId: string, page: number) => {
    const pageKey = getCategoryPageKey(categoryId, page);
    if (productPages[pageKey] || loadingPageKeys.has(pageKey)) return;

    setLoadingPageKeys((current) => new Set(current).add(pageKey));
    setPageErrors((current) => {
      const next = { ...current };
      delete next[pageKey];
      return next;
    });

    const params = new URLSearchParams({
      categoryId,
      page: String(page),
      pageSize: String(PRODUCTS_PER_CATEGORY_PAGE),
      status: initialData.filters.status,
    });
    if (initialData.filters.q) params.set("q", initialData.filters.q);
    if (initialData.filters.priceStatus) {
      params.set("priceStatus", initialData.filters.priceStatus);
    }

    try {
      const response = await fetch(`/api/products?${params.toString()}`);
      const result = (await response.json().catch(() => null)) as
        | ProductListResponse
        | { error?: string }
        | null;

      if (
        !response.ok ||
        !result ||
        !("items" in result) ||
        !("pagination" in result)
      ) {
        const message =
          result && "error" in result && result.error
            ? result.error
            : "No se pudieron cargar los productos de esta categoría.";
        setPageErrors((current) => ({ ...current, [pageKey]: message }));
        notify.error(message);
        return;
      }

      setProductPages((current) => ({ ...current, [pageKey]: result }));
    } catch {
      const message = "Error de conexión al cargar esta categoría.";
      setPageErrors((current) => ({ ...current, [pageKey]: message }));
      notify.error(message);
    } finally {
      setLoadingPageKeys((current) => {
        const next = new Set(current);
        next.delete(pageKey);
        return next;
      });
    }
  };

  const toggleCategory = (categoryId: string) => {
    const isExpanded = expandedCategoryIds.has(categoryId);
    setExpandedCategoryIds((current) => {
      const next = new Set(current);
      if (next.has(categoryId)) next.delete(categoryId);
      else next.add(categoryId);
      return next;
    });

    if (!isExpanded) {
      const categoryStateKey = getCategoryStateKey(categoryId);
      void loadCategoryPage(categoryId, pageByCategory[categoryStateKey] ?? 1);
    }
  };

  const invalidateProductPages = () => {
    setExpandedCategoryIds(new Set());
    setPageByCategory({});
    setProductPages({});
    setLoadingPageKeys(new Set());
    setPageErrors({});
  };

  const handleProductsChanged = () => {
    invalidateProductPages();
    router.refresh();
  };

  const handleCategoryPageChange = (categoryId: string, page: number) => {
    setPageByCategory((current) => ({
      ...current,
      [getCategoryStateKey(categoryId)]: page,
    }));
    void loadCategoryPage(categoryId, page);
  };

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
    <div className="space-y-4">
      <Card layer={1} padding="lg" className="space-y-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="md:col-span-4">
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
            searchable
          />
        </div>
        <div className="md:col-span-3">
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
            {initialData.total} producto
            {initialData.total === 1 ? "" : "s"} encontrado
            {initialData.total === 1 ? "" : "s"}
          </span>
          <Button variant="ghost" size="sm" onClick={handleResetFilters}>
            Limpiar filtros
          </Button>
        </div>
      ) : null}

      {isPending ? (
        <div className="space-y-2.5" aria-busy="true" aria-label="Actualizando categorías">
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="flex items-center justify-between gap-3 rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white px-4 py-4"
            >
              <div className="flex min-w-0 items-center gap-3">
                <Skeleton rounded="lg" className="h-9 w-9 shrink-0" />
                <div className="space-y-2">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-3 w-24" />
                </div>
              </div>
              <Skeleton rounded="full" className="h-6 w-6 shrink-0" />
            </div>
          ))}
        </div>
      ) : initialData.groups.length === 0 ? (
        <EmptyState
          title="Sin productos para mostrar"
          description={
            hasFilters
              ? "No hay productos que coincidan con los filtros seleccionados."
              : "Aún no hay productos registrados en el catálogo."
          }
          action={
            hasFilters ? (
              <Button variant="outline" size="sm" onClick={handleResetFilters}>
                Limpiar filtros
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-2.5">
          {initialData.groups.map((category) => {
            const isExpanded = expandedCategoryIds.has(category.id);
            const page =
              pageByCategory[getCategoryStateKey(category.id)] ?? 1;
            const pageKey = getCategoryPageKey(category.id, page);
            const result = productPages[pageKey];
            const isLoading = loadingPageKeys.has(pageKey);
            const error = pageErrors[pageKey];

            return (
              <section
                key={category.id}
                className="overflow-hidden rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white shadow-xs"
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  aria-controls={`products-${category.id}`}
                  disabled={isPending}
                  onClick={() => toggleCategory(category.id)}
                  className="ps-pressable flex min-h-16 w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--ps-surface-subtle)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ps-teal-700)] disabled:cursor-wait disabled:opacity-70 sm:px-5"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--ps-radius-sm)] bg-[var(--ps-teal-soft)]/70 text-[var(--ps-teal-700)]">
                      <FlaskConical className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-[var(--ps-text)] sm:text-base">
                        {category.name}
                      </span>
                      <span className="block text-xs text-[var(--ps-text-secondary)]">
                        {category.productCount} producto
                        {category.productCount === 1 ? "" : "s"}
                      </span>
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <ChevronDown
                      className={`h-4 w-4 text-[var(--ps-text-secondary)] transition-transform ${
                        isExpanded ? "rotate-180" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </span>
                </button>

                {isExpanded ? (
                  <div
                    id={`products-${category.id}`}
                    className="space-y-4 border-t border-[var(--ps-border)] p-3 sm:p-4"
                  >
                    {result ? (
                      <>
                        <DataTable
                          data={result.items}
                          columns={columns}
                          keyExtractor={(row) => row.id}
                          stripedRows
                          comfortableRows
                          renderMobileCard={(row) => (
                            <button
                              type="button"
                              onClick={() => setDetailProductId(row.id)}
                              className="block w-full cursor-pointer text-left"
                            >
                              <span className="flex items-start justify-between gap-2">
                                <span className="min-w-0 flex-1">
                                  <span className="block text-sm font-semibold text-[var(--ps-text)]">
                                    {row.description}
                                  </span>
                                  <span className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--ps-text-secondary)]">
                                    <Package className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                    <span className="truncate">{category.name}</span>
                                    {!row.isActive ? <span>· Inactivo</span> : null}
                                  </span>
                                </span>
                                <Badge variant={getPriceStatusVariant(row.priceStatus)}>
                                  {getPriceStatusLabel(row.priceStatus)}
                                </Badge>
                              </span>
                              <span className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--ps-border)] pt-2.5 text-xs">
                                <span>
                                  <span className="block text-[var(--ps-text-secondary)]">
                                    PVP Divisas
                                  </span>
                                  <span className="ps-tabular font-semibold text-[var(--ps-text)]">
                                    {formatOptionalUsd(row.priceDivisas)}
                                  </span>
                                </span>
                                <span className="text-right">
                                  <span className="block text-[var(--ps-text-secondary)]">
                                    PVP Referencial
                                  </span>
                                  <span className="ps-tabular font-semibold text-[var(--ps-text)]">
                                    {formatOptionalUsd(row.priceReferencial)}
                                  </span>
                                </span>
                              </span>
                            </button>
                          )}
                        />
                        <Pagination
                          pagination={result.pagination}
                          itemLabel="productos"
                          onPageChange={(targetPage) =>
                            handleCategoryPageChange(category.id, targetPage)
                          }
                        />
                      </>
                    ) : isLoading ? (
                      <SkeletonTable rows={3} columns={4} variant="product" />
                    ) : error ? (
                      <EmptyState
                        title="No se pudo cargar esta categoría"
                        description={error}
                        action={
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void loadCategoryPage(category.id, page)}
                          >
                            Reintentar
                          </Button>
                        }
                      />
                    ) : null}
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      )}
    </Card>
    <ProductDetailModal
      productId={detailProductId}
      onClose={() => setDetailProductId(null)}
      canManage={canManage}
      categories={initialData.categories}
      onProductChanged={handleProductsChanged}
    />
    </div>
  );
}
