"use client";

import * as React from "react";
import { Search } from "lucide-react";
import { Badge, Button, Input, Pagination, Skeleton } from "@/src/components/ui";
import {
  TIPO_IMPUESTO_LABELS,
  type TipoImpuestoFiscal,
} from "@/src/lib/fiscal/types";
import { notify } from "@/src/lib/notify";

interface TaxProductRow {
  id: string;
  description: string;
  tipoImpuesto: TipoImpuestoFiscal;
  categoryId: string;
  categoryName: string;
}

interface TaxCategoryOption {
  id: string;
  name: string;
}

interface FiscalTaxCatalogPanelProps {
  canEdit: boolean;
}

type ViewMode = "productos" | "categorias";

const TAX_OPTIONS: Array<{
  value: TipoImpuestoFiscal;
  short: string;
  activeClass: string;
}> = [
  {
    value: "GRAVADO_16",
    short: "16%",
    activeClass: "bg-[var(--ps-green-700)] text-white shadow-2xs",
  },
  {
    value: "EXENTO",
    short: "Exento",
    activeClass: "bg-[var(--ps-teal-700)] text-white shadow-2xs",
  },
  {
    value: "REDUCIDO_8",
    short: "8%",
    activeClass: "bg-[#b45309] text-white shadow-2xs",
  },
];

// Selector limpio de IVA en 1 clic: por producto o por categoría completa
export function FiscalTaxCatalogPanel({ canEdit }: FiscalTaxCatalogPanelProps) {
  const [mode, setMode] = React.useState<ViewMode>("productos");
  const [q, setQ] = React.useState("");
  const [tipoFilter, setTipoFilter] = React.useState<TipoImpuestoFiscal | "ALL">(
    "ALL"
  );
  const [page, setPage] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [items, setItems] = React.useState<TaxProductRow[]>([]);
  const [categories, setCategories] = React.useState<TaxCategoryOption[]>([]);
  const [total, setTotal] = React.useState(0);
  const [totalPages, setTotalPages] = React.useState(1);
  const [busyKey, setBusyKey] = React.useState<string | null>(null);

  const loadPage = React.useCallback(
    async (nextPage: number, nextQ: string, nextTipo: string) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(nextPage),
          pageSize: "30",
          tipoImpuesto: nextTipo,
        });
        if (nextQ.trim()) params.set("q", nextQ.trim());

        const res = await fetch(
          `/api/fiscal/catalogo/impuesto?${params.toString()}`,
          { cache: "no-store" }
        );
        const data = (await res.json().catch(() => null)) as {
          items?: TaxProductRow[];
          categories?: TaxCategoryOption[];
          total?: number;
          page?: number;
          totalPages?: number;
          error?: string;
        } | null;

        if (!res.ok || !data || data.error) {
          notify.error(data?.error ?? "No se pudo cargar el catálogo.");
          return;
        }
        setItems(data.items ?? []);
        setCategories(data.categories ?? []);
        setTotal(data.total ?? 0);
        setPage(data.page ?? 1);
        setTotalPages(data.totalPages ?? 1);
      } catch {
        notify.error("Error de conexión al consultar productos.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadPage(1, q, tipoFilter);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [q, tipoFilter, loadPage]);

  async function handleSetProductTax(
    productId: string,
    tipoImpuesto: TipoImpuestoFiscal
  ) {
    if (!canEdit || busyKey) return;
    setBusyKey(productId);
    try {
      const res = await fetch("/api/fiscal/catalogo/impuesto", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, tipoImpuesto }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        notify.error(data?.error ?? "No se pudo actualizar el impuesto.");
        return;
      }
      setItems((prev) =>
        prev.map((item) =>
          item.id === productId ? { ...item, tipoImpuesto } : item
        )
      );
      notify.success(`Actualizado a ${TIPO_IMPUESTO_LABELS[tipoImpuesto]}.`);
    } catch {
      notify.error("Error de conexión al actualizar.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSetCategoryTax(
    cat: TaxCategoryOption,
    tipoImpuesto: TipoImpuestoFiscal
  ) {
    if (!canEdit || busyKey) return;
    setBusyKey(`cat-${cat.id}`);
    try {
      const res = await fetch("/api/fiscal/catalogo/impuesto", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ categoryId: cat.id, tipoImpuesto }),
      });
      const data = (await res.json().catch(() => null)) as {
        updatedCount?: number;
        error?: string;
      } | null;
      if (!res.ok) {
        notify.error(data?.error ?? "No se pudo actualizar la categoría.");
        return;
      }
      notify.success(
        `${cat.name}: ${data?.updatedCount ?? 0} productos marcados como ${TIPO_IMPUESTO_LABELS[tipoImpuesto]}.`
      );
      void loadPage(page, q, tipoFilter);
    } catch {
      notify.error("Error de conexión al actualizar la categoría.");
    } finally {
      setBusyKey(null);
    }
  }

  const filteredCategories = React.useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return categories;
    return categories.filter((c) => c.name.toLowerCase().includes(term));
  }, [categories, q]);

  return (
    <div className="space-y-3">
      {/* Selector de vista limpio + buscador */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-[var(--ps-radius-md)] bg-[var(--ps-inset)] p-1">
          <button
            type="button"
            onClick={() => setMode("productos")}
            className={`rounded-[var(--ps-radius-sm)] px-3 py-1 text-xs font-semibold transition ${
              mode === "productos"
                ? "bg-white text-[var(--ps-teal-800)] shadow-xs"
                : "text-[var(--ps-text-secondary)]"
            }`}
          >
            Por producto ({total})
          </button>
          <button
            type="button"
            onClick={() => setMode("categorias")}
            className={`rounded-[var(--ps-radius-sm)] px-3 py-1 text-xs font-semibold transition ${
              mode === "categorias"
                ? "bg-white text-[var(--ps-teal-800)] shadow-xs"
                : "text-[var(--ps-text-secondary)]"
            }`}
          >
            Por categoría ({categories.length})
          </button>
        </div>

        {mode === "productos" && (
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { value: "ALL", label: "Todos" },
                { value: "EXENTO", label: "Exentos" },
                { value: "GRAVADO_16", label: "16%" },
                { value: "REDUCIDO_8", label: "8%" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setTipoFilter(opt.value)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  tipoFilter === opt.value
                    ? "bg-[var(--ps-teal-soft)] text-[var(--ps-teal-800)]"
                    : "text-[var(--ps-text-secondary)] hover:bg-[var(--ps-surface-subtle)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <Input
        placeholder={
          mode === "productos"
            ? "Buscar producto…"
            : "Buscar categoría…"
        }
        leftIcon={<Search className="h-4 w-4" aria-hidden="true" />}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />

      {/* Vista Por Producto */}
      {mode === "productos" ? (
        loading ? (
          <div className="space-y-2">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
        ) : items.length === 0 ? (
          <p className="py-6 text-center text-xs text-[var(--ps-text-secondary)]">
            No se encontraron productos con ese filtro.
          </p>
        ) : (
          <div className="divide-y divide-[var(--ps-border)] overflow-hidden rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white">
            {items.map((p, idx) => (
              <div
                key={p.id}
                className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 ${
                  idx % 2 === 1 ? "bg-[var(--ps-teal-soft)]/40" : "bg-white"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-[var(--ps-text)]">
                    {p.description}
                  </p>
                  <p className="text-[11px] text-[var(--ps-text-secondary)]">
                    {p.categoryName}
                  </p>
                </div>

                {canEdit ? (
                  <div className="inline-flex shrink-0 rounded-[var(--ps-radius-sm)] bg-[var(--ps-inset)] p-0.5">
                    {TAX_OPTIONS.map((opt) => {
                      const active = p.tipoImpuesto === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={busyKey === p.id}
                          onClick={() =>
                            void handleSetProductTax(p.id, opt.value)
                          }
                          className={`rounded-[6px] px-2.5 py-1 text-[11px] font-semibold transition ${
                            active
                              ? opt.activeClass
                              : "text-[var(--ps-text-secondary)] hover:text-[var(--ps-text)]"
                          }`}
                        >
                          {opt.short}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <Badge
                    variant={p.tipoImpuesto === "EXENTO" ? "info" : "neutral"}
                    hideDefaultIcon
                  >
                    {TIPO_IMPUESTO_LABELS[p.tipoImpuesto]}
                  </Badge>
                )}
              </div>
            ))}
          </div>
        )
      ) : (
        /* Vista Por Categoría (aplicación masiva en 1 clic) */
        <div className="max-h-80 divide-y divide-[var(--ps-border)] overflow-y-auto rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white">
          {filteredCategories.map((cat, idx) => (
            <div
              key={cat.id}
              className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 ${
                idx % 2 === 1 ? "bg-[var(--ps-teal-soft)]/40" : "bg-white"
              }`}
            >
              <span className="text-xs font-semibold text-[var(--ps-text)]">
                {cat.name}
              </span>
              {canEdit && (
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyKey === `cat-${cat.id}`}
                    onClick={() => void handleSetCategoryTax(cat, "GRAVADO_16")}
                  >
                    Todo 16%
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busyKey === `cat-${cat.id}`}
                    onClick={() => void handleSetCategoryTax(cat, "EXENTO")}
                  >
                    Todo Exento
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {mode === "productos" && totalPages > 1 && (
        <Pagination
          pagination={{
            page,
            pageSize: 30,
            total,
            totalPages,
            hasNextPage: page < totalPages,
            hasPrevPage: page > 1,
          }}
          itemLabel="productos"
          onPageChange={(next) => void loadPage(next, q, tipoFilter)}
        />
      )}
    </div>
  );
}
