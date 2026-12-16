"use client";

import * as React from "react";
import { Calculator, Plus } from "lucide-react";
import { Badge, Button, Input, Modal, Select } from "@/src/components/ui";
import { calculatePricesFromCost } from "@/src/lib/catalog/cost-structure";
import { computePriceStatus } from "@/src/lib/catalog/normalize";
import {
  getPriceStatusLabel,
  getPriceStatusVariant,
} from "@/src/lib/catalog/labels";
import type { CategoryOption, ProductListItem } from "@/src/lib/catalog/queries";
import { notify } from "@/src/lib/notify";

export interface ProductFormModalProps {
  open: boolean;
  onClose: () => void;
  categories: CategoryOption[];
  initialCategoryId?: string;
  product?: ProductListItem | null;
  onSaved: (product: ProductListItem) => void;
}

interface InnerFormProps {
  activeCategories: CategoryOption[];
  initialCategoryId?: string;
  product?: ProductListItem | null;
  onClose: () => void;
  onSaved: (product: ProductListItem) => void;
  submitting: boolean;
  setSubmitting: React.Dispatch<React.SetStateAction<boolean>>;
}

function ProductFormBody({
  activeCategories,
  initialCategoryId,
  product,
  onClose,
  onSaved,
  setSubmitting,
}: InnerFormProps) {
  const isEditing = Boolean(product);
  const [extraCategories, setExtraCategories] = React.useState<CategoryOption[]>(
    []
  );
  const [creatingCategory, setCreatingCategory] = React.useState(false);
  const [newCategoryName, setNewCategoryName] = React.useState("");
  const [savingCategory, setSavingCategory] = React.useState(false);
  const [categoryError, setCategoryError] = React.useState<string | null>(null);

  const mergedCategories = React.useMemo(() => {
    const byId = new Map<string, CategoryOption>();
    for (const c of activeCategories) byId.set(c.id, c);
    for (const c of extraCategories) byId.set(c.id, c);
    return Array.from(byId.values()).sort((a, b) =>
      a.name.localeCompare(b.name, "es", { sensitivity: "base" })
    );
  }, [activeCategories, extraCategories]);

  const [categoryId, setCategoryId] = React.useState(
    () =>
      product?.categoryId ??
      initialCategoryId ??
      activeCategories[0]?.id ??
      ""
  );
  const [description, setDescription] = React.useState(
    () => product?.description ?? ""
  );
  const [priceDivisas, setPriceDivisas] = React.useState(
    () => product?.priceDivisas ?? ""
  );
  const [priceReferencial, setPriceReferencial] = React.useState(
    () => product?.priceReferencial ?? ""
  );
  const [priceReferencialForaneo, setPriceReferencialForaneo] = React.useState(
    () => product?.priceReferencialForaneo ?? ""
  );
  const [formError, setFormError] = React.useState<string | null>(null);
  const [costUsd, setCostUsd] = React.useState(() => product?.costUsd ?? "");
  const [marginDivisasPct, setMarginDivisasPct] = React.useState(
    () => product?.marginDivisasPct ?? ""
  );
  const [refGapPct, setRefGapPct] = React.useState(
    () => product?.refGapPct ?? ""
  );
  const [foraneoGapPct, setForaneoGapPct] = React.useState(
    () => product?.foraneoGapPct ?? ""
  );
  const [useCostCalculator, setUseCostCalculator] = React.useState(
    () => Boolean(product?.costUsd)
  );

  const applyCostCalculation = (
    nextCost: string,
    nextMargin: string,
    nextRefGap: string,
    nextForaneoGap: string
  ) => {
    const calculated = calculatePricesFromCost({
      costUsd: nextCost.trim() || null,
      marginDivisasPct: nextMargin.trim() || null,
      refGapPct: nextRefGap.trim() || null,
      foraneoGapPct: nextForaneoGap.trim() || null,
    });
    if (calculated.priceDivisas !== null) {
      setPriceDivisas(calculated.priceDivisas);
    }
    if (calculated.priceReferencial !== null) {
      setPriceReferencial(calculated.priceReferencial);
    }
    if (calculated.priceReferencialForaneo !== null) {
      setPriceReferencialForaneo(calculated.priceReferencialForaneo);
    }
  };

  const previewStatus = computePriceStatus(priceDivisas, priceReferencial);

  const categoryOptions = React.useMemo(
    () =>
      mergedCategories.map((c) => ({
        value: c.id,
        label: c.isActive ? c.name : `${c.name} (Inactiva)`,
      })),
    [mergedCategories]
  );

  const handleCreateCategory = async () => {
    const trimmed = newCategoryName.trim();
    if (trimmed.length < 2) {
      setCategoryError("Escribe al menos 2 caracteres para la categoría.");
      return;
    }
    setCategoryError(null);
    setSavingCategory(true);
    try {
      const res = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = (await res.json().catch(() => null)) as {
        category?: CategoryOption;
        error?: string;
      } | null;

      if (!res.ok || !data?.category) {
        setCategoryError(data?.error ?? "No se pudo crear la categoría.");
        return;
      }

      const created = data.category;
      setExtraCategories((prev) => [...prev, created]);
      setCategoryId(created.id);
      setNewCategoryName("");
      setCreatingCategory(false);
      notify.success(`Categoría "${created.name}" creada y seleccionada.`);
    } catch {
      setCategoryError("Error de conexión al crear la categoría.");
    } finally {
      setSavingCategory(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      const url = isEditing ? `/api/products/${product!.id}` : "/api/products";
      const method = isEditing ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update",
          categoryId,
          description,
          priceDivisas: priceDivisas.trim() || null,
          priceReferencial: priceReferencial.trim() || null,
          costUsd: costUsd.trim() || null,
          marginDivisasPct: marginDivisasPct.trim() || null,
          refGapPct: refGapPct.trim() || null,
          foraneoGapPct: foraneoGapPct.trim() || null,
          priceReferencialForaneo: priceReferencialForaneo.trim() || null,
        }),
      });

      const data = (await res.json().catch(() => null)) as {
        product?: ProductListItem;
        error?: string;
      } | null;

      if (!res.ok || !data?.product) {
        setFormError(data?.error ?? "No se pudo guardar el producto.");
        return;
      }

      notify.success(isEditing ? "Producto actualizado" : "Producto creado");
      onSaved(data.product);
      onClose();
    } catch {
      setFormError("Error de conexión al guardar el producto.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form id="product-form" onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--ps-text)]">
            Categoría
          </span>
          <button
            type="button"
            onClick={() => {
              setCreatingCategory((v) => !v);
              setCategoryError(null);
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ps-teal-700)] hover:underline"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{creatingCategory ? "Cancelar nueva" : "Nueva categoría"}</span>
          </button>
        </div>

        {creatingCategory ? (
          <div className="space-y-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/35 p-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="text"
                placeholder="Nombre de la nueva categoría (ej. REACTIVOS)"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleCreateCategory();
                  }
                }}
                autoFocus
                className="flex-1 rounded-lg border border-[var(--ps-teal-border)] bg-white px-3 py-2 text-sm text-[var(--ps-text)] focus:border-[var(--ps-teal-700)] focus:outline-none"
              />
              <Button
                type="button"
                size="sm"
                variant="primary"
                loading={savingCategory}
                onClick={() => void handleCreateCategory()}
                className="shrink-0"
              >
                Crear y usar
              </Button>
            </div>
            {categoryError ? (
              <p className="text-xs font-medium text-[var(--ps-danger-text)]">
                {categoryError}
              </p>
            ) : null}
          </div>
        ) : (
          <Select
            aria-label="Categoría"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            options={
              categoryOptions.length > 0
                ? categoryOptions
                : [{ value: "", label: "Crea una categoría primero" }]
            }
            disabled={categoryOptions.length === 0}
          />
        )}
      </div>

      <Input
        label="Descripción"
        placeholder="Ej. Acido Urico Directo 2x100ml"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        required
      />

      {/* Precios del producto con modo opcional de cálculo desde costo */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--ps-text-secondary)]">
            Precios de venta (PVP)
          </span>
          <button
            type="button"
            onClick={() => setUseCostCalculator((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
              useCostCalculator
                ? "border-[var(--ps-teal-700)] bg-[var(--ps-teal-700)] text-white shadow-xs"
                : "border-[var(--ps-border)] bg-white text-[var(--ps-text-secondary)] hover:border-[var(--ps-teal-border)] hover:text-[var(--ps-teal-700)]"
            }`}
          >
            <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {useCostCalculator
                ? "Calculadora activa"
                : "Calculadora de precios"}
            </span>
          </button>
        </div>

        {useCostCalculator ? (
          <div className="space-y-3">
            {/* Paso 1: Precio de compra */}
            <div className="flex flex-col gap-2.5 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <label
                  htmlFor="product-cost-usd"
                  className="block text-sm font-bold text-[var(--ps-text)]"
                >
                  ¿Cuánto te costó? ($)
                </label>
                <p className="text-[11px] text-[var(--ps-text-secondary)]">
                  Precio al que compras este producto al proveedor
                </p>
              </div>
              <div className="relative w-full sm:w-40">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-[var(--ps-text-secondary)]">
                  $
                </span>
                <input
                  id="product-cost-usd"
                  type="text"
                  inputMode="decimal"
                  placeholder="Ej. 10,00"
                  value={costUsd}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCostUsd(val);
                    applyCostCalculation(
                      val,
                      marginDivisasPct,
                      refGapPct,
                      foraneoGapPct
                    );
                  }}
                  className="w-full rounded-lg border-2 border-[var(--ps-teal-border)] bg-white py-2 pl-7 pr-3 text-right text-base font-bold tabular-nums text-[var(--ps-text)] focus:border-[var(--ps-teal-700)] focus:outline-none"
                />
              </div>
            </div>

            {/* Paso 2: 3 tarjetas integradas (% + PVP final editable) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {/* Divisas */}
              <div className="space-y-2.5 rounded-[var(--ps-radius-md)] border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)]/35 p-3">
                <p className="text-xs font-bold text-[var(--ps-green-800)]">
                  Divisas ($)
                </p>
                <label className="block space-y-1">
                  <span className="block text-[11px] text-[var(--ps-text-secondary)]">
                    % ganancia sobre costo
                  </span>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--ps-green-800)]">
                      +
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="30"
                      value={marginDivisasPct}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMarginDivisasPct(val);
                        applyCostCalculation(
                          costUsd,
                          val,
                          refGapPct,
                          foraneoGapPct
                        );
                      }}
                      className="w-full rounded-lg border border-[var(--ps-green-border)]/80 bg-white py-1.5 pl-6 pr-7 text-xs font-semibold tabular-nums text-[var(--ps-text)] focus:border-[var(--ps-green-700)] focus:outline-none"
                    />
                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--ps-text-secondary)]">
                      %
                    </span>
                  </div>
                </label>
                <label className="block space-y-1">
                  <span className="block text-[11px] font-medium text-[var(--ps-green-800)]">
                    PVP Divisas
                  </span>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[var(--ps-green-800)]">
                      $
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="0,00"
                      value={priceDivisas}
                      onChange={(e) => setPriceDivisas(e.target.value)}
                      className="w-full rounded-lg border border-[var(--ps-green-border)] bg-white py-1.5 pl-6 pr-2.5 text-sm font-bold tabular-nums text-[var(--ps-green-800)] focus:border-[var(--ps-green-700)] focus:outline-none"
                    />
                  </div>
                </label>
              </div>

              {/* Referencial */}
              <div className="space-y-2.5 rounded-[var(--ps-radius-md)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/35 p-3">
                <p className="text-xs font-bold text-[var(--ps-teal-700)]">
                  Referencial ($)
                </p>
                <label className="block space-y-1">
                  <span className="block text-[11px] text-[var(--ps-text-secondary)]">
                    % ganancia sobre costo
                  </span>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--ps-teal-700)]">
                      +
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="26"
                      value={refGapPct}
                      onChange={(e) => {
                        const val = e.target.value;
                        setRefGapPct(val);
                        applyCostCalculation(
                          costUsd,
                          marginDivisasPct,
                          val,
                          foraneoGapPct
                        );
                      }}
                      className="w-full rounded-lg border border-[var(--ps-teal-border)]/80 bg-white py-1.5 pl-6 pr-7 text-xs font-semibold tabular-nums text-[var(--ps-text)] focus:border-[var(--ps-teal-700)] focus:outline-none"
                    />
                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--ps-text-secondary)]">
                      %
                    </span>
                  </div>
                </label>
                <label className="block space-y-1">
                  <span className="block text-[11px] font-medium text-[var(--ps-teal-700)]">
                    PVP Referencial
                  </span>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[var(--ps-teal-700)]">
                      $
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="0,00"
                      value={priceReferencial}
                      onChange={(e) => setPriceReferencial(e.target.value)}
                      className="w-full rounded-lg border border-[var(--ps-teal-border)] bg-white py-1.5 pl-6 pr-2.5 text-sm font-bold tabular-nums text-[var(--ps-teal-700)] focus:border-[var(--ps-teal-700)] focus:outline-none"
                    />
                  </div>
                </label>
              </div>

              {/* Foráneo */}
              <div className="space-y-2.5 rounded-[var(--ps-radius-md)] border border-indigo-200 bg-indigo-50/45 p-3">
                <p className="text-xs font-bold text-indigo-700">
                  Foráneo ($) · Opc.
                </p>
                <label className="block space-y-1">
                  <span className="block text-[11px] text-[var(--ps-text-secondary)]">
                    % ganancia sobre costo
                  </span>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-indigo-700">
                      +
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="Opcional"
                      value={foraneoGapPct}
                      onChange={(e) => {
                        const val = e.target.value;
                        setForaneoGapPct(val);
                        applyCostCalculation(
                          costUsd,
                          marginDivisasPct,
                          refGapPct,
                          val
                        );
                      }}
                      className="w-full rounded-lg border border-indigo-200 bg-white py-1.5 pl-6 pr-7 text-xs font-semibold tabular-nums text-[var(--ps-text)] focus:border-indigo-500 focus:outline-none"
                    />
                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--ps-text-secondary)]">
                      %
                    </span>
                  </div>
                </label>
                <label className="block space-y-1">
                  <span className="block text-[11px] font-medium text-indigo-700">
                    PVP Ref. Foráneo
                  </span>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-indigo-700">
                      $
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="Opcional"
                      value={priceReferencialForaneo}
                      onChange={(e) => setPriceReferencialForaneo(e.target.value)}
                      className="w-full rounded-lg border border-indigo-200 bg-white py-1.5 pl-6 pr-2.5 text-sm font-bold tabular-nums text-indigo-700 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </label>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="PVP Divisas ($)"
              placeholder="Ej. 17,28"
              value={priceDivisas}
              onChange={(e) => setPriceDivisas(e.target.value)}
            />
            <Input
              label="PVP Referencial ($)"
              placeholder="Ej. 21,77"
              value={priceReferencial}
              onChange={(e) => setPriceReferencial(e.target.value)}
            />
            <Input
              label="PVP Ref. Foráneo ($)"
              placeholder="Ej. 24,50"
              value={priceReferencialForaneo}
              onChange={(e) => setPriceReferencialForaneo(e.target.value)}
            />
          </div>
        )}
      </div>

      <div className="flex items-center justify-between rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] px-3.5 py-2.5 text-xs">
        <span className="text-[var(--ps-text-secondary)]">
          Estado resultante del precio:
        </span>
        <Badge variant={getPriceStatusVariant(previewStatus)}>
          {getPriceStatusLabel(previewStatus)}
        </Badge>
      </div>

      {formError ? (
        <p className="text-xs font-medium text-[var(--ps-danger-text)]">
          {formError}
        </p>
      ) : null}
    </form>
  );
}

// Modal para crear o editar un producto del catálogo (solo ADMIN, 3.5)
export function ProductFormModal({
  open,
  onClose,
  categories,
  initialCategoryId,
  product,
  onSaved,
}: ProductFormModalProps) {
  const isEditing = Boolean(product);
  const [submitting, setSubmitting] = React.useState(false);

  const activeCategories = React.useMemo(
    () =>
      categories.filter(
        (c) => c.isActive || (product && c.id === product.categoryId)
      ),
    [categories, product]
  );

  return (
    <Modal
      open={open}
      onClose={() => !submitting && onClose()}
      title={isEditing ? "Editar producto" : "Nuevo producto"}
      description="Completa la información y los precios del producto."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="product-form"
            loading={submitting}
          >
            {isEditing ? "Guardar cambios" : "Crear producto"}
          </Button>
        </>
      }
    >
      {open ? (
        <ProductFormBody
          key={`${product?.id ?? "new"}:${initialCategoryId ?? ""}`}
          activeCategories={activeCategories}
          initialCategoryId={initialCategoryId}
          product={product}
          onClose={onClose}
          onSaved={onSaved}
          submitting={submitting}
          setSubmitting={setSubmitting}
        />
      ) : null}
    </Modal>
  );
}
