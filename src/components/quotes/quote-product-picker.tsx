"use client";

import * as React from "react";
import { Plus, Search, X } from "lucide-react";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Skeleton,
} from "@/src/components/ui";
import type { ProductListItem, ProductListResponse } from "@/src/lib/catalog/queries";
import { formatNumberVe } from "@/src/lib/format";
import { notify } from "@/src/lib/notify";
import { canAddProductToQuote } from "@/src/lib/quotes/validation";

export interface QuoteProductPickerProps {
  onAddProduct: (product: ProductListItem) => void;
  productQuantities: ReadonlyMap<string, number>;
}

// Búsqueda multipalabra bajo demanda y paginada del catálogo para agregar productos (5.4 / R1)
export function QuoteProductPicker({
  onAddProduct,
  productQuantities,
}: QuoteProductPickerProps) {
  const [query, setQuery] = React.useState("");
  const [onlyComplete, setOnlyComplete] = React.useState(true);
  const [results, setResults] = React.useState<ProductListItem[]>([]);
  const [page, setPage] = React.useState(1);
  const [hasMoreResults, setHasMoreResults] = React.useState(false);
  const [totalResults, setTotalResults] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const searchRequestId = React.useRef(0);

  const fetchProducts = React.useCallback(
    async (
      searchText: string,
      targetPage: number,
      append: boolean,
      completeOnly: boolean,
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
          q: searchText,
        });
        if (completeOnly) {
          params.set("priceStatus", "COMPLETO");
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

    if (searchText.length < 2) {
      return;
    }

    const timer = window.setTimeout(() => {
      void fetchProducts(searchText, 1, false, onlyComplete, requestId);
    }, 250);

    return () => window.clearTimeout(timer);
  }, [query, onlyComplete, fetchProducts]);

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
    setLoading(value.trim().length >= 2);
  }

  function handleToggleOnlyComplete(nextValue: boolean) {
    searchRequestId.current += 1;
    setOnlyComplete(nextValue);
    setResults([]);
    setPage(1);
    setHasMoreResults(false);
    setTotalResults(0);
    setLoading(query.trim().length >= 2);
  }

  const normalizedQuery = query.trim();

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex-1">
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
        </div>

        <Button
          type="button"
          size="sm"
          variant={onlyComplete ? "secondary" : "outline"}
          aria-pressed={!onlyComplete}
          onClick={() => handleToggleOnlyComplete(!onlyComplete)}
          className="shrink-0"
        >
          {onlyComplete ? "Solo cotizables" : "Mostrando todos"}
        </Button>
      </div>

      {normalizedQuery.length < 2 ? (
        <p className="rounded-[var(--ps-radius-md)] bg-[var(--ps-surface-subtle)] px-3 py-2 text-xs text-[var(--ps-text-secondary)]">
          Escribe al menos 2 caracteres para buscar en el catálogo.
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
          description={
            onlyComplete
              ? `No encontramos productos activos con precio completo para "${normalizedQuery}".`
              : `No encontramos productos activos para "${normalizedQuery}".`
          }
          action={
            onlyComplete ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => handleToggleOnlyComplete(false)}
              >
                Incluir productos sin precio completo
              </Button>
            ) : undefined
          }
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
                        : "Solo productos con ambos precios completos pueden agregarse (R1)"
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{quantity > 0 ? `${quantity} agregados` : "Agregar"}</span>
                  </Button>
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
                    page + 1,
                    true,
                    onlyComplete,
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
