"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calculator,
  Check,
  Loader2,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { AppShell } from "@/src/components/layout/app-shell";
import { Button, Select } from "@/src/components/ui";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import { calculatePricesFromCost } from "@/src/lib/catalog/cost-structure";
import type {
  CategoryOption,
  ProductListItem,
  ProductListResponse,
} from "@/src/lib/catalog/queries";
import { formatNumberVe } from "@/src/lib/format";
import { notify } from "@/src/lib/notify";

interface WorkspaceCostItem {
  id: string;
  description: string;
  categoryName: string;
  originalDivisas: string | null;
  originalReferencial: string | null;
  originalForaneo: string | null;
  costUsd: string;
  marginDivisasPct: string;
  refGapPct: string;
  foraneoGapPct: string;
  priceDivisas: string;
  priceReferencial: string;
  priceReferencialForaneo: string;
}

function recalcItem(item: WorkspaceCostItem): WorkspaceCostItem {
  const calc = calculatePricesFromCost({
    costUsd: item.costUsd.trim() || null,
    marginDivisasPct: item.marginDivisasPct.trim() || null,
    refGapPct: item.refGapPct.trim() || null,
    foraneoGapPct: item.foraneoGapPct.trim() || null,
  });
  return {
    ...item,
    priceDivisas: calc.priceDivisas ?? item.priceDivisas,
    priceReferencial: calc.priceReferencial ?? item.priceReferencial,
    priceReferencialForaneo:
      calc.priceReferencialForaneo ?? item.priceReferencialForaneo,
  };
}

function toWorkspaceItem(
  product: ProductListItem,
  globalPcts?: { div: string; ref: string; foraneo: string }
): WorkspaceCostItem {
  const base: WorkspaceCostItem = {
    id: product.id,
    description: product.description,
    categoryName: product.categoryName,
    originalDivisas: product.priceDivisas,
    originalReferencial: product.priceReferencial,
    originalForaneo: product.priceReferencialForaneo,
    costUsd: product.costUsd ?? "",
    marginDivisasPct:
      product.marginDivisasPct ?? (globalPcts?.div.trim() || ""),
    refGapPct: product.refGapPct ?? (globalPcts?.ref.trim() || ""),
    foraneoGapPct:
      product.foraneoGapPct ?? (globalPcts?.foraneo.trim() || ""),
    priceDivisas: product.priceDivisas ?? "",
    priceReferencial: product.priceReferencial ?? "",
    priceReferencialForaneo: product.priceReferencialForaneo ?? "",
  };
  return recalcItem(base);
}

interface CostStructureClientProps {
  categories: CategoryOption[];
  bcvIndicator?: BcvIndicatorData;
  userName: string;
}

// Estructura de costos orientada a porcentajes globales y actualización por lotes (solo ADMIN)
export function CostStructureClient({
  categories,
  bcvIndicator,
  userName,
}: CostStructureClientProps) {
  const router = useRouter();
  const [workspaceItems, setWorkspaceItems] = React.useState<WorkspaceCostItem[]>(
    []
  );
  const [saving, setSaving] = React.useState(false);

  // Buscador instantáneo de productos
  const [query, setQuery] = React.useState("");
  const [searching, setSearching] = React.useState(false);
  const [results, setResults] = React.useState<ProductListItem[]>([]);
  const [dropdownOpen, setDropdownOpen] = React.useState(false);
  const searchBoxRef = React.useRef<HTMLDivElement | null>(null);

  // Carga automática al elegir categoría
  const [selectedCategoryId, setSelectedCategoryId] = React.useState("");
  const [loadingCategory, setLoadingCategory] = React.useState(false);

  // Porcentajes globales (se aplican en vivo a la lista actual)
  const [globalDivPct, setGlobalDivPct] = React.useState("");
  const [globalRefPct, setGlobalRefPct] = React.useState("");
  const [globalForPct, setGlobalForPct] = React.useState("");

  const workspaceIds = React.useMemo(
    () => new Set(workspaceItems.map((item) => item.id)),
    [workspaceItems]
  );

  React.useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  React.useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const params = new URLSearchParams({
          q: trimmed,
          status: "active",
          pageSize: "12",
        });
        const res = await fetch(`/api/products?${params.toString()}`, {
          signal: controller.signal,
        });
        const data = (await res.json().catch(() => null)) as ProductListResponse | null;
        if (!controller.signal.aborted && res.ok && data?.items) {
          setResults(data.items);
          setDropdownOpen(true);
        }
      } catch {
        // Ignora abort
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const addProductToWorkspace = (product: ProductListItem) => {
    if (workspaceIds.has(product.id)) {
      notify.info(`"${product.description}" ya está en tu lista.`);
      return;
    }
    setWorkspaceItems((prev) => [
      toWorkspaceItem(product, {
        div: globalDivPct,
        ref: globalRefPct,
        foraneo: globalForPct,
      }),
      ...prev,
    ]);
    setQuery("");
    setResults([]);
    setDropdownOpen(false);
  };

  // Carga los productos de la categoría inmediatamente al seleccionarla
  const handleSelectCategory = async (catId: string) => {
    setSelectedCategoryId(catId);
    if (!catId || loadingCategory) return;

    setLoadingCategory(true);
    try {
      const params = new URLSearchParams({
        categoryId: catId,
        status: "active",
        pageSize: "100",
      });
      const res = await fetch(`/api/products?${params.toString()}`);
      const data = (await res.json().catch(() => null)) as ProductListResponse | null;
      if (!res.ok || !data?.items) {
        notify.error("No se pudieron cargar los productos de esa categoría.");
        return;
      }
      if (data.items.length === 0) {
        notify.info("Esa categoría no tiene productos activos.");
        return;
      }

      const globalPcts = {
        div: globalDivPct,
        ref: globalRefPct,
        foraneo: globalForPct,
      };
      let added = 0;
      setWorkspaceItems((prev) => {
        const existing = new Set(prev.map((i) => i.id));
        const toAdd: WorkspaceCostItem[] = [];
        for (const p of data.items) {
          if (!existing.has(p.id)) {
            toAdd.push(toWorkspaceItem(p, globalPcts));
            added += 1;
          }
        }
        return [...prev, ...toAdd];
      });
      if (added > 0) {
        notify.success(`${added} producto(s) agregados a tu lista.`);
      } else {
        notify.info("Todos los productos de esa categoría ya estaban en tu lista.");
      }
    } catch {
      notify.error("Error de conexión al cargar la categoría.");
    } finally {
      setLoadingCategory(false);
      setSelectedCategoryId("");
    }
  };

  // Al cambiar un % global, actualiza en vivo todos los productos en la lista actual
  const handleGlobalPctChange = (
    field: "marginDivisasPct" | "refGapPct" | "foraneoGapPct",
    value: string
  ) => {
    if (field === "marginDivisasPct") setGlobalDivPct(value);
    if (field === "refGapPct") setGlobalRefPct(value);
    if (field === "foraneoGapPct") setGlobalForPct(value);

    const trimmed = value.trim();
    if (!trimmed) return;

    setWorkspaceItems((prev) =>
      prev.map((item) => recalcItem({ ...item, [field]: value }))
    );
  };

  const removeFromWorkspace = (id: string) => {
    setWorkspaceItems((prev) => prev.filter((item) => item.id !== id));
  };

  const updateItemCost = (id: string, value: string) => {
    setWorkspaceItems((prev) =>
      prev.map((item) =>
        item.id === id ? recalcItem({ ...item, costUsd: value }) : item
      )
    );
  };

  const updateItemPrice = (
    id: string,
    field: "priceDivisas" | "priceReferencial" | "priceReferencialForaneo",
    value: string
  ) => {
    setWorkspaceItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  const handleSaveAll = async () => {
    if (workspaceItems.length === 0 || saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/products/costs/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "ROWS",
          items: workspaceItems.map((item) => ({
            id: item.id,
            costUsd: item.costUsd.trim() || null,
            marginDivisasPct: item.marginDivisasPct.trim() || null,
            refGapPct: item.refGapPct.trim() || null,
            foraneoGapPct: item.foraneoGapPct.trim() || null,
            priceDivisas: item.priceDivisas.trim() || null,
            priceReferencial: item.priceReferencial.trim() || null,
            priceReferencialForaneo: item.priceReferencialForaneo.trim() || null,
          })),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        updatedCount?: number;
        error?: string;
      } | null;

      if (!res.ok) {
        notify.error(data?.error ?? "No se pudieron actualizar los precios.");
        return;
      }

      notify.success(
        `${data?.updatedCount ?? workspaceItems.length} producto(s) actualizados en el catálogo.`
      );
      setWorkspaceItems([]);
      router.refresh();
    } catch {
      notify.error("Error de conexión al guardar los precios.");
    } finally {
      setSaving(false);
    }
  };

  const categoryOptions = React.useMemo(
    () => [
      {
        value: "",
        label: loadingCategory
          ? "Cargando categoría..."
          : "Agregar categoría completa...",
      },
      ...categories.map((c) => ({ value: c.id, label: c.name })),
    ],
    [categories, loadingCategory]
  );

  return (
    <AppShell
      title="Estructura de costos"
      subtitle="Define porcentajes globales de ganancia y actualiza varios productos de una sola vez"
      bcvIndicator={bcvIndicator}
      userName={userName}
      userRole="admin"
      headerActions={
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/productos">
            <Button size="sm" variant="secondary" className="gap-1.5">
              <ArrowLeft className="h-4 w-4" />
              <span>Volver a Productos</span>
            </Button>
          </Link>
          {workspaceItems.length > 0 ? (
            <Button
              size="sm"
              variant="primary"
              className="gap-1.5"
              loading={saving}
              onClick={() => void handleSaveAll()}
            >
              <Save className="h-4 w-4" />
              <span>Actualizar precios ({workspaceItems.length})</span>
            </Button>
          ) : null}
        </div>
      }
    >
      <div className="w-full space-y-5 pb-16">
        {/* Bloque 1: Buscador instantáneo + selector amplio de categoría (carga automática) */}
        <section className="ps-layer-1 rounded-[var(--ps-radius-xl)] p-4 sm:p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div ref={searchBoxRef} className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ps-teal-700)]"
                aria-hidden="true"
              />
              <input
                type="text"
                placeholder="Buscar y agregar producto (ej. Agar, Acido Urico...)"
                value={query}
                onFocus={() => {
                  if (results.length > 0) setDropdownOpen(true);
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  setQuery(val);
                  if (val.trim().length < 2) {
                    setResults([]);
                    setSearching(false);
                    setDropdownOpen(false);
                  }
                }}
                className="w-full rounded-[var(--ps-radius-md)] border-2 border-[var(--ps-border)] bg-white py-2.5 pl-10 pr-9 text-sm text-[var(--ps-text)] focus:border-[var(--ps-teal-700)] focus:outline-none"
              />
              {searching ? (
                <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[var(--ps-teal-700)]" />
              ) : query ? (
                <button
                  type="button"
                  aria-label="Limpiar búsqueda"
                  onClick={() => {
                    setQuery("");
                    setResults([]);
                    setDropdownOpen(false);
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--ps-text-secondary)] hover:text-[var(--ps-text)]"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}

              {dropdownOpen && query.trim().length >= 2 ? (
                <div className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-72 overflow-y-auto rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-1 shadow-lg">
                  {results.length === 0 && !searching ? (
                    <p className="px-3 py-4 text-center text-xs text-[var(--ps-text-secondary)]">
                      No se encontraron productos activos con &ldquo;{query.trim()}&rdquo;.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--ps-border)]/50">
                      {results.map((product) => {
                        const alreadyAdded = workspaceIds.has(product.id);
                        return (
                          <button
                            key={product.id}
                            type="button"
                            disabled={alreadyAdded}
                            onClick={() => addProductToWorkspace(product)}
                            className={`flex w-full items-center justify-between gap-2.5 rounded-[var(--ps-radius-sm)] px-2.5 py-2.5 text-left transition sm:px-3 ${
                              alreadyAdded
                                ? "cursor-default opacity-55"
                                : "hover:bg-[var(--ps-teal-soft)]/50"
                            }`}
                          >
                            <p className="min-w-0 flex-1 text-[13px] leading-snug sm:truncate sm:text-sm">
                              <span className="font-semibold text-[var(--ps-text)]">
                                {product.description}
                              </span>
                              <span className="text-xs text-[var(--ps-text-secondary)]">
                                {" - "}
                                {product.categoryName}
                              </span>
                            </p>
                            <span
                              aria-label={alreadyAdded ? "Agregado" : "Agregar"}
                              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold sm:h-auto sm:w-auto sm:gap-1 sm:px-2.5 sm:py-1 ${
                                alreadyAdded
                                  ? "bg-[var(--ps-surface-subtle)] text-[var(--ps-text-secondary)]"
                                  : "bg-[var(--ps-teal-soft)] text-[var(--ps-teal-700)]"
                              }`}
                            >
                              {alreadyAdded ? (
                                <>
                                  <Check className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                                  <span className="hidden sm:inline">Agregado</span>
                                </>
                              ) : (
                                <>
                                  <Plus className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                                  <span className="hidden sm:inline">Agregar</span>
                                </>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            {/* Selector amplio de categoría (carga automáticamente al elegir) */}
            <div className="w-full md:w-80 md:shrink-0">
              <Select
                aria-label="Agregar categoría completa"
                value={selectedCategoryId}
                disabled={loadingCategory}
                onChange={(e) => void handleSelectCategory(e.target.value)}
                options={categoryOptions}
              />
            </div>
          </div>
        </section>

        {/* Bloque 2: Porcentajes globales de ganancia (sobre el costo) */}
        <section className="ps-layer-1 rounded-[var(--ps-radius-xl)] border border-[var(--ps-teal-border)]/70 p-4 sm:p-5 space-y-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--ps-text)]">
              Porcentajes de ganancia (% sobre costo)
            </h2>
            <p className="text-xs text-[var(--ps-text-secondary)]">
              Se aplican automáticamente sobre el costo de los productos de tu lista.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block rounded-[var(--ps-radius-md)] border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)]/35 p-3 space-y-1.5">
              <span className="block text-xs font-bold text-[var(--ps-green-800)]">
                % Divisas
              </span>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[var(--ps-green-800)]">
                  +
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="Ej. 30"
                  value={globalDivPct}
                  onChange={(e) =>
                    handleGlobalPctChange("marginDivisasPct", e.target.value)
                  }
                  className="w-full rounded-lg border border-[var(--ps-green-border)] bg-white py-2 pl-7 pr-8 text-sm font-bold tabular-nums text-[var(--ps-text)] focus:border-[var(--ps-green-700)] focus:outline-none"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--ps-text-secondary)]">
                  %
                </span>
              </div>
            </label>

            <label className="block rounded-[var(--ps-radius-md)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/35 p-3 space-y-1.5">
              <span className="block text-xs font-bold text-[var(--ps-teal-700)]">
                % Referencial
              </span>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[var(--ps-teal-700)]">
                  +
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="Ej. 40"
                  value={globalRefPct}
                  onChange={(e) =>
                    handleGlobalPctChange("refGapPct", e.target.value)
                  }
                  className="w-full rounded-lg border border-[var(--ps-teal-border)] bg-white py-2 pl-7 pr-8 text-sm font-bold tabular-nums text-[var(--ps-text)] focus:border-[var(--ps-teal-700)] focus:outline-none"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--ps-text-secondary)]">
                  %
                </span>
              </div>
            </label>

            <label className="block rounded-[var(--ps-radius-md)] border border-indigo-200 bg-indigo-50/45 p-3 space-y-1.5">
              <span className="block text-xs font-bold text-indigo-700">
                % Foráneo (opcional)
              </span>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-indigo-700">
                  +
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="Ej. 50"
                  value={globalForPct}
                  onChange={(e) =>
                    handleGlobalPctChange("foraneoGapPct", e.target.value)
                  }
                  className="w-full rounded-lg border border-indigo-200 bg-white py-2 pl-7 pr-8 text-sm font-bold tabular-nums text-[var(--ps-text)] focus:border-indigo-500 focus:outline-none"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--ps-text-secondary)]">
                  %
                </span>
              </div>
            </label>
          </div>
        </section>

        {/* Bloque 3: Lista de productos seleccionados */}
        {workspaceItems.length === 0 ? (
          <div className="rounded-[var(--ps-radius-xl)] border border-dashed border-[var(--ps-border)] bg-white/70 px-6 py-12 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--ps-teal-soft)] text-[var(--ps-teal-700)]">
              <Calculator className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="mt-3 text-base font-bold text-[var(--ps-text)]">
              Sin productos en tu lista
            </h2>
            <p className="mx-auto mt-1 max-w-lg text-xs text-[var(--ps-text-secondary)]">
              Busca productos arriba o elige una categoría para agregarlos aquí y
              calcular sus precios desde el costo.
            </p>
          </div>
        ) : (
          <>
            {/* Lista única y limpia: un solo input de costo por fila y los 3 precios resultantes */}
            <section className="ps-layer-1 overflow-hidden rounded-[var(--ps-radius-xl)]">
              <div className="hidden grid-cols-[minmax(0,1fr)_124px_124px_124px_124px_32px] items-center gap-3 border-b border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] px-5 py-3 text-[11px] font-semibold uppercase tracking-wide text-[var(--ps-text-secondary)] md:grid">
                <span>Producto</span>
                <span className="text-right">Costo ($)</span>
                <span className="text-right text-[var(--ps-green-800)]">
                  Divisas ($)
                </span>
                <span className="text-right text-[var(--ps-teal-700)]">
                  Referencial ($)
                </span>
                <span className="text-right text-indigo-700">Foráneo ($)</span>
                <span />
              </div>

              <div className="divide-y divide-[var(--ps-border)]/70">
                {workspaceItems.map((item) => (
                  <div
                    key={item.id}
                    className="grid grid-cols-1 items-center gap-3 px-4 py-3.5 transition hover:bg-[var(--ps-surface-subtle)]/40 md:grid-cols-[minmax(0,1fr)_124px_124px_124px_124px_32px] md:px-5"
                  >
                    {/* Producto */}
                    <div className="flex items-start justify-between gap-2 md:block min-w-0">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[var(--ps-text)]">
                          {item.description}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                          <span className="font-medium text-[var(--ps-text-secondary)]">
                            {item.categoryName}
                          </span>
                          {item.originalDivisas ||
                          item.originalReferencial ||
                          item.originalForaneo ? (
                            <>
                              <span className="text-[var(--ps-border)]">·</span>
                              <span className="text-[var(--ps-text-secondary)]">
                                Actual:
                              </span>
                              {item.originalDivisas ? (
                                <span className="rounded-full bg-[var(--ps-green-soft)] px-2 py-0.5 font-semibold text-[var(--ps-green-800)]">
                                  ${formatNumberVe(item.originalDivisas)} div.
                                </span>
                              ) : null}
                              {item.originalReferencial ? (
                                <span className="rounded-full bg-[var(--ps-teal-soft)] px-2 py-0.5 font-semibold text-[var(--ps-teal-700)]">
                                  ${formatNumberVe(item.originalReferencial)} ref.
                                </span>
                              ) : null}
                              {item.originalForaneo ? (
                                <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                                  ${formatNumberVe(item.originalForaneo)} for.
                                </span>
                              ) : null}
                            </>
                          ) : (
                            <span className="text-[var(--ps-text-secondary)]">
                              · Sin precios aún
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        title="Quitar de la lista"
                        onClick={() => removeFromWorkspace(item.id)}
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--ps-text-secondary)] hover:bg-[var(--ps-danger-bg)] hover:text-[var(--ps-danger-text)] md:hidden"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Único input: Costo ($) */}
                    <div className="flex items-center justify-between gap-2 md:block">
                      <span className="text-xs font-medium text-[var(--ps-text-secondary)] md:hidden">
                        Costo ($):
                      </span>
                      <div className="relative w-36 md:w-full">
                        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[var(--ps-text-secondary)]">
                          $
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="0,00"
                          aria-label={`Costo de ${item.description}`}
                          value={item.costUsd}
                          onChange={(e) => updateItemCost(item.id, e.target.value)}
                          className="w-full rounded-lg border border-[var(--ps-border)] bg-white py-1.5 pl-6 pr-2.5 text-right text-sm font-bold tabular-nums text-[var(--ps-text)] focus:border-[var(--ps-teal-700)] focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Resultado Divisas (editable) */}
                    <div className="flex items-center justify-between gap-2 md:block">
                      <span className="text-xs text-[var(--ps-text-secondary)] md:hidden">
                        Divisas ($):
                      </span>
                      <div className="relative w-36 md:w-full">
                        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[var(--ps-green-800)]/70">
                          $
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="0,00"
                          aria-label={`PVP Divisas de ${item.description}`}
                          value={item.priceDivisas}
                          onChange={(e) =>
                            updateItemPrice(
                              item.id,
                              "priceDivisas",
                              e.target.value
                            )
                          }
                          className="w-full rounded-lg border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)]/30 py-1.5 pl-6 pr-2.5 text-right text-sm font-bold tabular-nums text-[var(--ps-green-800)] transition focus:border-[var(--ps-green-700)] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Resultado Referencial (editable) */}
                    <div className="flex items-center justify-between gap-2 md:block">
                      <span className="text-xs text-[var(--ps-text-secondary)] md:hidden">
                        Referencial ($):
                      </span>
                      <div className="relative w-36 md:w-full">
                        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[var(--ps-teal-700)]/70">
                          $
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="0,00"
                          aria-label={`PVP Referencial de ${item.description}`}
                          value={item.priceReferencial}
                          onChange={(e) =>
                            updateItemPrice(
                              item.id,
                              "priceReferencial",
                              e.target.value
                            )
                          }
                          className="w-full rounded-lg border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/30 py-1.5 pl-6 pr-2.5 text-right text-sm font-bold tabular-nums text-[var(--ps-teal-700)] transition focus:border-[var(--ps-teal-700)] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Resultado Foráneo (editable) */}
                    <div className="flex items-center justify-between gap-2 md:block">
                      <span className="text-xs text-[var(--ps-text-secondary)] md:hidden">
                        Foráneo ($):
                      </span>
                      <div className="relative w-36 md:w-full">
                        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-indigo-700/70">
                          $
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="Opcional"
                          aria-label={`PVP Foráneo de ${item.description}`}
                          value={item.priceReferencialForaneo}
                          onChange={(e) =>
                            updateItemPrice(
                              item.id,
                              "priceReferencialForaneo",
                              e.target.value
                            )
                          }
                          className="w-full rounded-lg border border-indigo-200 bg-indigo-50/35 py-1.5 pl-6 pr-2.5 text-right text-sm font-bold tabular-nums text-indigo-700 transition focus:border-indigo-500 focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Quitar fila (desktop) */}
                    <div className="hidden justify-end md:flex">
                      <button
                        type="button"
                        title="Quitar de la lista"
                        onClick={() => removeFromWorkspace(item.id)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ps-text-secondary)] hover:bg-[var(--ps-danger-bg)] hover:text-[var(--ps-danger-text)]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={saving}
                className="gap-1.5 text-[var(--ps-text-secondary)]"
                onClick={() => setWorkspaceItems([])}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Limpiar lista</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="primary"
                loading={saving}
                className="gap-1.5"
                onClick={() => void handleSaveAll()}
              >
                <Save className="h-4 w-4" />
                <span>Actualizar precios ({workspaceItems.length})</span>
              </Button>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
