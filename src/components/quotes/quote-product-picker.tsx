"use client";

import * as React from "react";
import { Minus, Plus, Search, X } from "lucide-react";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Select,
  Skeleton,
} from "@/src/components/ui";
import type { ProductListItem, ProductListResponse } from "@/src/lib/catalog/queries";
import { formatNumberVe } from "@/src/lib/format";
import { notify } from "@/src/lib/notify";
import {
  canAddProductToQuote,
  MAX_LINE_QUANTITY,
  MIN_LINE_QUANTITY,
} from "@/src/lib/quotes/validation";

interface CategoryOption {
  id: string;
  name: string;
  isActive: boolean;
}

export interface QuoteProductPickerProps {
  onAddProduct: (product: ProductListItem) => void;
  productQuantities: ReadonlyMap<string, number>;
  quantityDrafts?: Record<string, string>;
  onQuantityChange?: (productId: string, rawValue: string) => void;
  onStepQuantity?: (productId: string, delta: number) => void;
}

// Búsqueda multipalabra bajo demanda y paginada del catálogo para agregar productos (5.4 / R1)
export function QuoteProductPicker({
  onAddProduct,
  productQuantities,
  quantityDrafts = {},
  onQuantityChange,
  onStepQuantity,
}: QuoteProductPickerProps) {
  const [query, setQuery] = React.useState("");
  const [categoryId, setCategoryId] = React.useState("");
  const [categories, setCategories] = React.useState<CategoryOption[]>([]);
  const [results, setResults] = React.useState<ProductListItem[]>([]);
  const [page, setPage] = React.useState(1);
  const [hasMoreResults, setHasMoreResults] = React.useState(false);
  const [totalResults, setTotalResults] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const searchRequestId = React.useRef(0);

  React.useEffect(() => {
    const controller = new AbortController();
    fetch("/api/categories", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { items?: CategoryOption[] } | null) => {
        if (!controller.signal.aborted && Array.isArray(data?.items)) {
          setCategories(data.items.filter((cat) => cat.isActive));
        }
      })
      .catch(() => {
        // Opcional: si falla la carga de categorías, el buscador de texto sigue operando
      });
    return () => controller.abort();
  }, []);

  const fetchProducts = React.useCallback(
    async (
      searchText: string,
      selectedCategoryId: string,
      targetPage: number,
      append: boolean,
      requestId: number
    ) => {
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }

      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          pageSize: "10",
          status: "active",
          priceStatus: "COMPLETO",
          q: searchText,
        });
        if (selectedCategoryId) {
          params.set("categoryId", selectedCategoryId);
        }

        const res = await fetch(`/api/products?${params.toString()}`);
        const data = (await res.json().catch(() => null)) as ProductListResponse | null;

        if (requestId !== searchRequestId.current) return;

        if (!res.ok || !data) {
          notify.error("No se pudo consultar el catálogo de productos.");
          return;
        }

        setResults((prev) => (append ? [...prev, ...data.items] : data.items));
        setPage(data.pagination.page);
        setHasMoreResults(data.pagination.hasNextPage);
        setTotalResults(data.pagination.total);
      } catch {
        if (requestId === searchRequestId.current) {
          notify.error("Error de conexión al buscar productos.");
        }
      } finally {
        if (requestId === searchRequestId.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    []
  );

  React.useEffect(() => {
    const requestId = ++searchRequestId.current;
    const searchText = query.trim();

    if (searchText.length < 2 && !categoryId) {
      return;
    }

    const delay = searchText.length >= 2 ? 250 : 0;
    const timer = window.setTimeout(() => {
      void fetchProducts(searchText, categoryId, 1, false, requestId);
    }, delay);

    return () => window.clearTimeout(timer);
  }, [query, categoryId, fetchProducts]);

  function handleSelect(product: ProductListItem) {
    const check = canAddProductToQuote(product);
    if (!check.ok) {
      notify.warning(check.error);
      return;
    }
    onAddProduct(product);
  }

  function handleQueryChange(value: string) {
    searchRequestId.current += 1;
    setQuery(value);
    setResults([]);
    setPage(1);
    setHasMoreResults(false);
    setTotalResults(0);
    setLoading(value.trim().length >= 2 || Boolean(categoryId));
  }

  function handleCategoryChange(nextCategoryId: string) {
    searchRequestId.current += 1;
    setCategoryId(nextCategoryId);
    setResults([]);
    setPage(1);
    setHasMoreResults(false);
    setTotalResults(0);
    setLoading(query.trim().length >= 2 || Boolean(nextCategoryId));
  }

  const normalizedQuery = query.trim();
  const canSearch = normalizedQuery.length >= 2 || Boolean(categoryId);

  const categoryOptions = React.useMemo(
    () => [
      { value: "", label: "Todas las categorías" },
      ...categories.map((cat) => ({ value: cat.id, label: cat.name })),
    ],
    [categories]
  );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)]">
        <Input
          aria-label="Buscar producto por descripción o categoría"
          placeholder="Buscar producto o categoría (ej. guante latex)…"
          surface="inset"
          value={query}
          onChange={(e) => handleQueryChange(e.target.value)}
          leftIcon={<Search className="h-4 w-4" />}
          rightSlot={
            query ? (
              <button
                type="button"
                aria-label="Limpiar búsqueda de producto"
                onClick={() => handleQueryChange("")}
                className="rounded-full p-1 text-[var(--ps-text-secondary)] hover:text-[var(--ps-text)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : undefined
          }
        />

        <Select
          aria-label="Filtrar productos por categoría"
          value={categoryId}
          onChange={(e) => handleCategoryChange(e.target.value)}
          options={categoryOptions}
        />
      </div>

      {!canSearch ? (
        <p className="rounded-[var(--ps-radius-md)] bg-[var(--ps-surface-subtle)] px-3 py-2 text-xs text-[var(--ps-text-secondary)]">
          Escribe al menos 2 caracteres o elige una categoría para explorar el catálogo.
        </p>
      ) : loading ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" aria-busy="true">
          {Array.from({ length: 4 }, (_, idx) => (
            <div
              key={idx}
              className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-3 space-y-2"
            >
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </div>
      ) : results.length === 0 ? (
        <EmptyState
          title="No hay productos coincidentes"
          description={`No encontramos productos activos con precio completo para "${normalizedQuery}".`}
        />
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {results.map((product) => {
              const canAdd = canAddProductToQuote(product).ok;
              const quantity = productQuantities.get(product.id) ?? 0;
              const addActionLabel =
                quantity > 0
                  ? `Agregar otra unidad de ${product.description}`
                  : `Agregar ${product.description} a la orden`;

              return (
                <div
                  key={product.id}
                  className="flex items-center justify-between gap-3 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-semibold text-[var(--ps-text)]">
                      {product.description}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--ps-text-secondary)]">
                      {product.categoryName}
                    </p>
                    {canAdd ? (
                      <p className="mt-1 text-xs font-medium tabular-nums text-[var(--ps-text-secondary)]">
                        Divisas{" "}
                        <span className="font-semibold text-[var(--ps-green-800)]">
                          ${formatNumberVe(product.priceDivisas ?? 0)}
                        </span>{" "}
                        · Ref{" "}
                        <span className="font-semibold text-[var(--ps-teal-700)]">
                          ${formatNumberVe(product.priceReferencial ?? 0)}
                        </span>
                        {product.priceReferencialForaneo ? (
                          <>
                            {" "}
                            · Foráneo{" "}
                            <span className="font-semibold text-indigo-700">
                              ${formatNumberVe(product.priceReferencialForaneo)}
                            </span>
                          </>
                        ) : null}
                      </p>
                    ) : (
                      <div className="mt-1.5">
                        <Badge
                          variant={
                            product.priceStatus === "INCOMPLETO"
                              ? "warning"
                              : "neutral"
                          }
                        >
                          {product.priceStatus === "INCOMPLETO"
                            ? "Precio incompleto"
                            : "Sin precio"}
                        </Badge>
                      </div>
                    )}
                  </div>

                  {canAdd && quantity > 0 && onStepQuantity && onQuantityChange ? (
                    <div className="inline-flex shrink-0 items-center rounded-full border border-[var(--ps-green-border)] bg-white p-0.5 shadow-xs">
                      <button
                        type="button"
                        aria-label={`Disminuir cantidad de ${product.description}`}
                        disabled={quantity <= MIN_LINE_QUANTITY}
                        onClick={() => onStepQuantity(product.id, -1)}
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--ps-text-secondary)] hover:bg-[var(--ps-surface-subtle)] hover:text-[var(--ps-text)] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`Cantidad en orden de ${product.description}`}
                        value={
                          product.id in quantityDrafts
                            ? quantityDrafts[product.id]
                            : String(quantity)
                        }
                        onChange={(e) => onQuantityChange(product.id, e.target.value)}
                        className="w-11 bg-transparent text-center text-xs font-bold tabular-nums text-[var(--ps-green-800)] focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label={`Aumentar cantidad de ${product.description}`}
                        disabled={quantity >= MAX_LINE_QUANTITY}
                        onClick={() => onStepQuantity(product.id, 1)}
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--ps-green-800)] hover:bg-[var(--ps-green-soft)] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant={canAdd ? (quantity > 0 ? "secondary" : "primary") : "ghost"}
                      disabled={!canAdd}
                      onClick={() => handleSelect(product)}
                      className="shrink-0 gap-1"
                      aria-label={
                        canAdd && quantity > 0
                          ? `${addActionLabel}. Actualmente hay ${quantity}.`
                          : addActionLabel
                      }
                      title={
                        canAdd
                          ? addActionLabel
                          : "Solo productos con ambos precios completos pueden agregarse"
                      }
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{quantity > 0 ? `${quantity} agregados` : "Agregar"}</span>
                    </Button>
                  )}
                </div>
              );
            })}
          </div>

          {hasMoreResults ? (
            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-[var(--ps-text-secondary)]">
                Mostrando {results.length} de {totalResults} productos
              </span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={loadingMore}
                onClick={() =>
                  void fetchProducts(
                    normalizedQuery,
                    categoryId,
                    page + 1,
                    true,
                    searchRequestId.current
                  )
                }
              >
                {loadingMore ? "Cargando…" : "Cargar más productos"}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
