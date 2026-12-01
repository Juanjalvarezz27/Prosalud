"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Minus,
  PackagePlus,
  Percent,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { AppShell } from "@/src/components/layout/app-shell";
import { Badge, Button, EmptyState, Modal, Skeleton } from "@/src/components/ui";
import { cn } from "@/src/lib/cn";
import type { DiscountType } from "@/src/generated/prisma/client";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import type { ProductListItem } from "@/src/lib/catalog/queries";
import type { ClientListItem } from "@/src/lib/clients/queries";
import { formatBs, formatNumberVe, formatUsd } from "@/src/lib/format";
import { notify } from "@/src/lib/notify";
import { calculateQuoteTotals } from "@/src/lib/quotes/totals";
import {
  canAddProductToQuote,
  MAX_LINE_QUANTITY,
  MAX_QUOTE_LINES,
  MIN_LINE_QUANTITY,
  validateLineQuantity,
} from "@/src/lib/quotes/validation";
import { QuoteClientSelector } from "./quote-client-selector";
import { QuoteProductPicker } from "./quote-product-picker";

export interface QuoteDraftDiscount {
  type: DiscountType;
  value: string;
}

export interface QuoteDraftLine {
  productId: string;
  description: string;
  categoryName: string;
  priceDivisas: string;
  priceReferencial: string;
  quantity: number;
  discount?: QuoteDraftDiscount | null;
}

export interface QuoteBuilderProps {
  mode?: "create" | "edit";
  inModal?: boolean;
  onCreated?: () => void;
  quoteId?: string;
  quoteNumber?: string;
  initialClient?: ClientListItem | null;
  initialQuickClientName?: string;
  initialLines?: QuoteDraftLine[];
  initialGlobalDiscount?: QuoteDraftDiscount | null;
  duplicateWarning?: string | null;
  canCreateClient: boolean;
  bcvIndicator: BcvIndicatorData;
  userName?: string;
  userRole?: "admin" | "trabajador";
}

export function QuoteBuilderSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando constructor de cotización">
      <div className="ps-layer-1 rounded-[var(--ps-radius-lg)] p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-5 w-44" />
          <Skeleton rounded="lg" className="h-9 w-32" />
        </div>
        <Skeleton rounded="lg" className="h-11 w-full" />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Skeleton rounded="lg" className="h-16 w-full" />
          <Skeleton rounded="lg" className="h-16 w-full" />
        </div>
      </div>

      <div className="ps-layer-1 rounded-[var(--ps-radius-lg)] p-4 sm:p-5 space-y-3">
        <Skeleton className="h-5 w-48" />
        <Skeleton rounded="lg" className="h-11 w-full" />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Skeleton rounded="lg" className="h-20 w-full" />
          <Skeleton rounded="lg" className="h-20 w-full" />
        </div>
      </div>
    </div>
  );
}

// Armador de cotizaciones siguiendo la estructura móvil/escritorio del Anexo B.3
export function QuoteBuilder({
  mode = "create",
  inModal = false,
  onCreated,
  quoteId,
  quoteNumber,
  initialClient = null,
  initialQuickClientName = "",
  initialLines = [],
  initialGlobalDiscount = null,
  duplicateWarning = null,
  canCreateClient,
  bcvIndicator,
  userName,
  userRole = "admin",
}: QuoteBuilderProps) {
  const router = useRouter();
  const [selectedClient, setSelectedClient] = React.useState<ClientListItem | null>(
    initialClient
  );
  const [quickClientName, setQuickClientName] = React.useState(
    initialQuickClientName
  );
  const [lines, setLines] = React.useState<QuoteDraftLine[]>(initialLines);
  const [quantityDrafts, setQuantityDrafts] = React.useState<Record<string, string>>({});
  const [discountModalProductId, setDiscountModalProductId] = React.useState<
    string | null
  >(null);
  const [globalDiscountType, setGlobalDiscountType] =
    React.useState<DiscountType>(initialGlobalDiscount?.type ?? "PERCENTAGE");
  const [globalDiscountValue, setGlobalDiscountValue] = React.useState(
    initialGlobalDiscount?.value ?? ""
  );
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (duplicateWarning) {
      notify.warning(duplicateWarning);
    }
  }, [duplicateWarning]);

  const productQuantities = React.useMemo(
    () => new Map(lines.map((line) => [line.productId, line.quantity])),
    [lines]
  );

  const globalDiscount = React.useMemo(() => {
    const trimmed = globalDiscountValue.trim();
    if (!trimmed) return null;
    return { type: globalDiscountType, value: trimmed };
  }, [globalDiscountType, globalDiscountValue]);

  const totals = React.useMemo(
    () =>
      calculateQuoteTotals(
        lines.map((line) => ({
          productId: line.productId,
          quantity: line.quantity,
          priceDivisas: line.priceDivisas,
          priceReferencial: line.priceReferencial,
          discount: line.discount?.value.trim() ? line.discount : null,
        })),
        bcvIndicator.value,
        globalDiscount
      ),
    [lines, bcvIndicator.value, globalDiscount]
  );

  const lineTotalsMap = React.useMemo(() => {
    const map = new Map<string, (typeof totals.lines)[number]>();
    for (const item of totals.lines) {
      map.set(item.productId, item);
    }
    return map;
  }, [totals.lines]);
  const discountModalLine = lines.find(
    (line) => line.productId === discountModalProductId
  );
  const discountModalCalc = discountModalLine
    ? lineTotalsMap.get(discountModalLine.productId)
    : undefined;
  const discountModalType =
    discountModalLine?.discount?.type ?? "PERCENTAGE";
  const portalTarget = typeof document === "undefined" ? null : document.body;

  function handleAddProduct(product: ProductListItem) {
    const check = canAddProductToQuote(product);
    if (!check.ok) {
      notify.error(check.error);
      return;
    }

    const existing = lines.find((line) => line.productId === product.id);
    if (existing) {
      if (existing.quantity >= MAX_LINE_QUANTITY) {
        notify.warning(
          `El producto "${product.description}" ya alcanzó la cantidad máxima (${formatNumberVe(MAX_LINE_QUANTITY, 0)}).`
        );
        return;
      }

      const nextQuantity = existing.quantity + 1;
      setLines((prev) =>
        prev.map((line) =>
          line.productId === product.id
            ? { ...line, quantity: nextQuantity }
            : line
        )
      );
      notify.success(
        `${nextQuantity} ${nextQuantity === 1 ? "unidad" : "unidades"} en la cotización: ${product.description}`
      );
      return;
    }

    if (lines.length >= MAX_QUOTE_LINES) {
      notify.warning(
        `Una cotización puede tener como máximo ${MAX_QUOTE_LINES} líneas (R18).`
      );
      return;
    }

    setLines((prev) => [
      ...prev,
      {
        productId: product.id,
        description: product.description,
        categoryName: product.categoryName,
        priceDivisas: product.priceDivisas ?? "0.00",
        priceReferencial: product.priceReferencial ?? "0.00",
        quantity: 1,
        discount: null,
      },
    ]);
    notify.success(`1 unidad en la cotización: ${product.description}`);
  }

  function handleQuantityChange(productId: string, rawValue: string | number) {
    const str = String(rawValue);
    if (str === "") {
      setQuantityDrafts((prev) => ({ ...prev, [productId]: "" }));
      return;
    }

    const validated = validateLineQuantity(str);
    if (!validated.ok) {
      setQuantityDrafts((prev) => ({ ...prev, [productId]: str }));
      notify.warning(validated.error);
      return;
    }

    setQuantityDrafts((prev) => {
      if (!(productId in prev)) return prev;
      const next = { ...prev };
      delete next[productId];
      return next;
    });
    setLines((prev) =>
      prev.map((line) =>
        line.productId === productId
          ? { ...line, quantity: validated.quantity }
          : line
      )
    );
  }

  function handleStepQuantity(productId: string, delta: number) {
    const current = lines.find((line) => line.productId === productId);
    if (!current) return;

    const next = current.quantity + delta;
    if (next < MIN_LINE_QUANTITY || next > MAX_LINE_QUANTITY) {
      return;
    }

    setQuantityDrafts((prev) => {
      if (!(productId in prev)) return prev;
      const copy = { ...prev };
      delete copy[productId];
      return copy;
    });
    setLines((prev) =>
      prev.map((line) =>
        line.productId === productId ? { ...line, quantity: next } : line
      )
    );
  }

  function handleLineDiscountChange(
    productId: string,
    discount: QuoteDraftDiscount | null
  ) {
    setLines((prev) =>
      prev.map((line) =>
        line.productId === productId ? { ...line, discount } : line
      )
    );
  }

  function handleRemoveLine(productId: string) {
    setLines((prev) => prev.filter((line) => line.productId !== productId));
  }

  const hasAnyDiscount =
    totals.globalDiscountRefCents > 0n ||
    totals.lines.some((line) => line.discountRefCents > 0n);

  const canSave =
    lines.length > 0 &&
    totals.isValidTotal &&
    bcvIndicator.hasRate &&
    !submitting;

  async function handleSaveQuote() {
    if (lines.length === 0) {
      notify.warning("Agrega al menos un producto con precio completo.");
      return;
    }
    if (!totals.isValidTotal) {
      notify.error(
        totals.discountError ??
          "Corrige los descuentos para que el total sea mayor que 0,00."
      );
      return;
    }
    if (!bcvIndicator.hasRate) {
      notify.error("No hay tasa BCV registrada para calcular el total en Bs.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        clientId: selectedClient?.id ?? null,
        quickClientName: selectedClient ? null : quickClientName.trim() || null,
        lines: lines.map((line) => ({
          productId: line.productId,
          quantity: line.quantity,
          discount: line.discount?.value.trim() ? line.discount : null,
        })),
        globalDiscount: globalDiscountValue.trim()
          ? { type: globalDiscountType, value: globalDiscountValue.trim() }
          : null,
      };

      const isEditing = mode === "edit" && Boolean(quoteId);
      const url = isEditing ? `/api/quotes/${quoteId}` : "/api/quotes";
      const method = isEditing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => null)) as {
        quote?: { id: string; quoteNumber: string };
        error?: string;
      } | null;

      if (!res.ok || !data?.quote) {
        notify.error(data?.error ?? "No se pudo guardar la cotización.");
        return;
      }

      notify.success(
        isEditing
          ? `Cotización ${data.quote.quoteNumber} actualizada`
          : `Cotización ${data.quote.quoteNumber} guardada`
      );
      if (isEditing) {
        router.push(`/cotizaciones/${data.quote.id}`);
      } else if (onCreated) {
        onCreated();
      } else {
        router.push("/cotizaciones");
      }
      router.refresh();
    } catch {
      notify.error("Error de conexión al guardar la cotización.");
    } finally {
      setSubmitting(false);
    }
  }

  const discountModal =
    discountModalLine && portalTarget
      ? createPortal(
          <Modal
            open
            onClose={() => setDiscountModalProductId(null)}
            title="Descuento del producto"
            description={discountModalLine.description}
            titleIcon={<Percent className="h-5 w-5" aria-hidden="true" />}
            size="sm"
            footer={
              <>
                {discountModalLine.discount?.value.trim() ? (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      handleLineDiscountChange(
                        discountModalLine.productId,
                        null
                      );
                      setDiscountModalProductId(null);
                    }}
                    className="mr-auto gap-1 text-[var(--ps-danger-text)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Quitar descuento
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => setDiscountModalProductId(null)}
                >
                  Listo
                </Button>
              </>
            }
          >
            <div className="space-y-4">
              <div>
                <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wide text-[var(--ps-text-secondary)]">
                  Tipo de descuento
                </span>
                <div
                  role="group"
                  aria-label={`Tipo de descuento para ${discountModalLine.description}`}
                  className="inline-flex w-full rounded-lg border border-[var(--ps-border)] bg-[var(--ps-inset)] p-1"
                >
                  <button
                    type="button"
                    aria-pressed={discountModalType === "PERCENTAGE"}
                    onClick={() =>
                      handleLineDiscountChange(discountModalLine.productId, {
                        type: "PERCENTAGE",
                        value: discountModalLine.discount?.value ?? "",
                      })
                    }
                    className={`flex-1 rounded-md px-2.5 py-2 text-xs font-semibold transition ${
                      discountModalType === "PERCENTAGE"
                        ? "bg-white text-[var(--ps-teal-700)] shadow-xs"
                        : "text-[var(--ps-text-secondary)] hover:text-[var(--ps-text)]"
                    }`}
                  >
                    Porcentaje (%)
                  </button>
                  <button
                    type="button"
                    aria-pressed={discountModalType === "FIXED_AMOUNT"}
                    onClick={() =>
                      handleLineDiscountChange(discountModalLine.productId, {
                        type: "FIXED_AMOUNT",
                        value: discountModalLine.discount?.value ?? "",
                      })
                    }
                    className={`flex-1 rounded-md px-2.5 py-2 text-xs font-semibold transition ${
                      discountModalType === "FIXED_AMOUNT"
                        ? "bg-white text-[var(--ps-teal-700)] shadow-xs"
                        : "text-[var(--ps-text-secondary)] hover:text-[var(--ps-text)]"
                    }`}
                  >
                    Monto ($ ref.)
                  </button>
                </div>
              </div>

              <label className="block">
                <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wide text-[var(--ps-text-secondary)]">
                  Valor
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder={
                    discountModalType === "PERCENTAGE"
                      ? "Ej. 10"
                      : "Ej. 5,00"
                  }
                  aria-label={`Valor del descuento para ${discountModalLine.description}`}
                  value={discountModalLine.discount?.value ?? ""}
                  onChange={(e) =>
                    handleLineDiscountChange(discountModalLine.productId, {
                      type: discountModalType,
                      value: e.target.value,
                    })
                  }
                  className="h-10 w-full rounded-lg border border-[var(--ps-border)] bg-white px-3 text-sm font-semibold tabular-nums text-[var(--ps-text)] focus:border-[var(--ps-teal-700)] focus:outline-none"
                />
              </label>

              {discountModalCalc?.discountError ? (
                <p
                  role="alert"
                  className="text-xs font-medium text-[var(--ps-danger-text)]"
                >
                  {discountModalCalc.discountError}
                </p>
              ) : null}
              {discountModalCalc &&
              discountModalCalc.discountRefCents > 0n ? (
                <div className="flex items-center justify-between gap-3 rounded-lg bg-[var(--ps-warn-bg)] px-3 py-2">
                  <span className="text-xs font-medium text-[var(--ps-text-secondary)]">
                    Descuento aplicado
                  </span>
                  <Badge variant="warning">
                    -{formatUsd(discountModalCalc.discountRefCents)} ref.
                  </Badge>
                </div>
              ) : null}
            </div>
          </Modal>,
          portalTarget
        )
      : null;

  const builderContent = (
    <>
      <div
        className={cn(
          "space-y-5",
          inModal ? "pb-0" : "pb-48 lg:pb-8"
        )}
      >
        {/* Aviso si no hay tasa BCV registrada aún */}
        {!bcvIndicator.hasRate ? (
          <div className="flex items-start gap-3 rounded-[var(--ps-radius-lg)] border border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)] p-4 text-sm text-[var(--ps-warn-text)]">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-semibold">No hay tasa BCV registrada</p>
              <p className="mt-0.5 text-xs">
                Para guardar una cotización con montos en Bs., el sistema requiere una tasa BCV vigente.
              </p>
            </div>
          </div>
        ) : null}
        {inModal && bcvIndicator.hasRate && bcvIndicator.isOutdated ? (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-[var(--ps-radius-lg)] border border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)] p-4 text-sm text-[var(--ps-warn-text)]"
          >
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <p>
              <span className="font-semibold">Tasa BCV desactualizada:</span>{" "}
              no hay tasa registrada para la fecha valor{" "}
              <span className="font-semibold tabular-nums">
                {bcvIndicator.formattedTargetDate}
              </span>
              . Se opera con la última tasa válida ({bcvIndicator.formattedValue}, del{" "}
              {bcvIndicator.formattedDate} · {bcvIndicator.sourceLabel}).
            </p>
          </div>
        ) : null}

        {/* 1. Agregar productos y cantidades primero (presupuesto rápido o formal) */}
        <section className="ps-layer-1 rounded-[var(--ps-radius-lg)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--ps-text)]">
                1. Agregar productos
              </h2>
              <p className="text-xs text-[var(--ps-text-secondary)]">
                Solo productos con ambos precios completos pueden agregarse (R1).
              </p>
            </div>
            <span className="text-xs font-semibold tabular-nums text-[var(--ps-text-secondary)]">
              {lines.length} / {MAX_QUOTE_LINES} líneas
            </span>
          </div>

          <QuoteProductPicker
            onAddProduct={handleAddProduct}
            productQuantities={productQuantities}
          />

          {/* Tarjetas de líneas agregadas según Anexo B.3 */}
          <div className="border-t border-[var(--ps-border)] pt-4 space-y-3">
            <h3 className="text-sm font-semibold text-[var(--ps-text)]">
              Líneas en la cotización ({lines.length})
            </h3>

            {lines.length === 0 ? (
              <EmptyState
                icon={<PackagePlus className="h-6 w-6" aria-hidden="true" />}
                title="Aún no hay productos agregados"
                description="Usa el buscador de arriba para agregar productos con precios completos."
              />
            ) : (
              <div className="space-y-2.5">
                {lines.map((line) => {
                  const calc = lineTotalsMap.get(line.productId);
                          const isDiscountOpen =
                            discountModalProductId === line.productId;

                  return (
                    <div
                      key={line.productId}
                      className="rounded-[var(--ps-radius-md)] border border-[var(--ps-muted-border)] bg-[#f4f7f8] px-3.5 py-3 shadow-xs sm:px-4"
                    >
                      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto_auto] md:items-center">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold leading-5 text-[var(--ps-text)]">
                            {line.description}
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="text-xs text-[var(--ps-text-secondary)]">
                              {line.categoryName}
                            </span>
                            <span
                              aria-hidden="true"
                              className="h-1 w-1 rounded-full bg-[var(--ps-border)]"
                            />
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              aria-expanded={isDiscountOpen}
                              onClick={() =>
                                setDiscountModalProductId(line.productId)
                              }
                              className={`h-7 gap-1 px-1.5 text-xs ${
                                isDiscountOpen
                                  ? "bg-[var(--ps-teal-soft)] text-[var(--ps-teal-700)]"
                                  : ""
                              }`}
                            >
                              <Percent className="h-3.5 w-3.5" />
                              <span>Descuento</span>
                            </Button>
                            {calc && calc.discountRefCents > 0n ? (
                              <Badge variant="warning">
                                -{formatUsd(calc.discountRefCents)} ref.
                              </Badge>
                            ) : null}
                            <button
                              type="button"
                              aria-label={`Quitar ${line.description}`}
                              onClick={() => handleRemoveLine(line.productId)}
                              className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-xs text-[var(--ps-text-secondary)] transition hover:bg-[var(--ps-danger-bg)] hover:text-[var(--ps-danger-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ps-danger-text)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Quitar
                            </button>
                          </div>
                        </div>

                        <div className="border-t border-[var(--ps-border)] pt-3 md:border-l md:border-t-0 md:pl-4 md:pt-0">
                          <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wide text-[var(--ps-text-secondary)]">
                            Cantidad
                          </span>
                          <div className="inline-flex items-center gap-1 rounded-full border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-1">
                            <button
                              type="button"
                              aria-label={`Disminuir cantidad de ${line.description}`}
                              disabled={line.quantity <= MIN_LINE_QUANTITY}
                              onClick={() => handleStepQuantity(line.productId, -1)}
                              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--ps-border)] bg-white text-[var(--ps-text-secondary)] shadow-xs transition hover:border-[var(--ps-teal-700)] hover:text-[var(--ps-teal-700)] disabled:cursor-not-allowed disabled:bg-[var(--ps-surface-subtle)] disabled:text-[var(--ps-muted-text)]"
                            >
                              <Minus
                                aria-hidden="true"
                                className="h-3.5 w-3.5"
                                strokeWidth={2.5}
                              />
                            </button>
                            <input
                              type="number"
                              min={MIN_LINE_QUANTITY}
                              max={MAX_LINE_QUANTITY}
                              step={1}
                              aria-label={`Cantidad de ${line.description}`}
                              value={quantityDrafts[line.productId] ?? line.quantity}
                              onChange={(e) =>
                                handleQuantityChange(line.productId, e.target.value)
                              }
                              onBlur={() =>
                                setQuantityDrafts((prev) => {
                                  if (!(line.productId in prev)) return prev;
                                  const next = { ...prev };
                                  delete next[line.productId];
                                  return next;
                                })
                              }
                              className="h-7 w-9 appearance-none border-0 bg-transparent p-0 text-center text-sm font-semibold tabular-nums text-[var(--ps-text)] focus:outline-none"
                            />
                            <button
                              type="button"
                              aria-label={`Aumentar cantidad de ${line.description}`}
                              disabled={line.quantity >= MAX_LINE_QUANTITY}
                              onClick={() => handleStepQuantity(line.productId, 1)}
                              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--ps-border)] bg-white text-[var(--ps-text-secondary)] shadow-xs transition hover:border-[var(--ps-teal-700)] hover:text-[var(--ps-teal-700)] disabled:cursor-not-allowed disabled:bg-[var(--ps-surface-subtle)] disabled:text-[var(--ps-muted-text)]"
                            >
                              <Plus
                                aria-hidden="true"
                                className="h-3.5 w-3.5"
                                strokeWidth={2.5}
                              />
                            </button>
                          </div>
                        </div>

                        <div className="border-t border-[var(--ps-border)] pt-3 md:border-l md:border-t-0 md:pl-4 md:pt-0">
                          <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-[var(--ps-text-secondary)]">
                            Total
                          </p>
                          {calc ? (
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <span className="text-[10px] text-[var(--ps-text-secondary)]">
                                  Divisas
                                </span>
                                <p className="text-sm font-bold tabular-nums text-[var(--ps-green-800)]">
                                  {formatUsd(calc.totalDivisasCents)}
                                </p>
                              </div>
                              <div className="border-l border-[var(--ps-border)] pl-3">
                                <span className="text-[10px] text-[var(--ps-text-secondary)]">
                                  Referencial
                                </span>
                                <p className="text-sm font-bold tabular-nums text-[var(--ps-teal-700)]">
                                  {formatUsd(calc.totalRefCents)}
                                </p>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      </div>

                    </div>
                  );
                })}
              </div>
            )}

            {lines.length > 0 ? (
              <div className="border-t border-[var(--ps-border)] pt-3">
                <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-3 sm:p-4">
                  <div className="space-y-3">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] text-[var(--ps-teal-700)]">
                        <Percent className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-sm font-semibold text-[var(--ps-text)]">
                            Descuento global de la cotización
                          </h4>
                          <Badge variant="neutral" hideDefaultIcon>
                            Opcional
                          </Badge>
                        </div>
                        {totals.globalDiscountRefCents > 0n ? (
                          <p className="mt-1 text-xs font-medium tabular-nums text-[var(--ps-teal-700)]">
                            Aplicado: -{formatUsd(totals.globalDiscountRefCents)} ref.
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div
                        role="group"
                        aria-label="Tipo de descuento global"
                        className="inline-flex rounded-lg border border-[var(--ps-border)] bg-white p-1"
                      >
                        <button
                          type="button"
                          aria-pressed={globalDiscountType === "PERCENTAGE"}
                          onClick={() => setGlobalDiscountType("PERCENTAGE")}
                          className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                            globalDiscountType === "PERCENTAGE"
                              ? "bg-[var(--ps-teal-soft)] text-[var(--ps-teal-700)] shadow-xs"
                              : "text-[var(--ps-text-secondary)] hover:text-[var(--ps-text)]"
                          }`}
                        >
                          Porcentaje
                        </button>
                        <button
                          type="button"
                          aria-pressed={globalDiscountType === "FIXED_AMOUNT"}
                          onClick={() => setGlobalDiscountType("FIXED_AMOUNT")}
                          className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                            globalDiscountType === "FIXED_AMOUNT"
                              ? "bg-[var(--ps-teal-soft)] text-[var(--ps-teal-700)] shadow-xs"
                              : "text-[var(--ps-text-secondary)] hover:text-[var(--ps-text)]"
                          }`}
                        >
                          Monto ($ ref.)
                        </button>
                      </div>

                      <label className="relative block w-36">
                        <span className="sr-only">Valor del descuento global</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label="Valor del descuento global"
                          placeholder={
                            globalDiscountType === "PERCENTAGE"
                              ? "Ej. 10"
                              : "Ej. 15,00"
                          }
                          value={globalDiscountValue}
                          onChange={(e) => setGlobalDiscountValue(e.target.value)}
                          className="h-10 w-full rounded-lg border border-[var(--ps-border)] bg-white px-3 pr-12 text-sm font-semibold tabular-nums text-[var(--ps-text)] placeholder:font-normal focus:border-[var(--ps-teal-700)] focus:outline-none"
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[var(--ps-text-secondary)]"
                        >
                          {globalDiscountType === "PERCENTAGE" ? "%" : "$ ref."}
                        </span>
                      </label>

                      {globalDiscountValue ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setGlobalDiscountValue("")}
                          className="gap-1"
                        >
                          <X className="h-3.5 w-3.5" />
                          Quitar
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  {totals.discountError ? (
                    <p
                      role="alert"
                      className="mt-2 text-xs font-semibold text-[var(--ps-danger-text)]"
                    >
                      {totals.discountError}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </section>

        {/* 2. Cliente o referencia rápida (opcional) */}
        <QuoteClientSelector
          selectedClient={selectedClient}
          onSelectClient={setSelectedClient}
          quickClientName={quickClientName}
          onQuickClientNameChange={setQuickClientName}
          canCreateClient={canCreateClient}
        />

        {/* Hoja inferior flotante de totales dobles y tasa BCV (R3 / R16 / Anexo B.3) */}
        <aside
          className={cn(
            "ps-layer-3 rounded-[var(--ps-radius-xl)] border border-[var(--ps-border)] p-4",
            inModal
              ? "sticky bottom-0 z-20"
              : "fixed inset-x-3 bottom-3 z-30 lg:static lg:inset-auto"
          )}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="grid grid-cols-2 gap-4 sm:flex sm:items-center sm:gap-6">
              <div>
                <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                  Pagando en efectivo $
                </p>
                <p className="text-lg font-bold tabular-nums text-[var(--ps-green-800)]">
                  {formatUsd(totals.totalDivisasCents)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                  Pagando en Bs ({formatUsd(totals.totalRefCents)} ref.)
                </p>
                <p className="text-lg font-bold tabular-nums text-[var(--ps-teal-700)]">
                  {formatBs(totals.totalBsCents)}
                </p>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                  Tasa BCV · {bcvIndicator.formattedDate || "Sin fecha"}
                </p>
                <p className="text-xs font-semibold tabular-nums text-[var(--ps-text)]">
                  {bcvIndicator.hasRate
                    ? bcvIndicator.formattedValue
                    : "Pendiente"}
                  {hasAnyDiscount ? " · Con descuento" : ""}
                </p>
              </div>
            </div>

            <div className="flex flex-col items-stretch gap-1.5 sm:items-end">
              {lines.length === 0 ? (
                <span className="text-center text-[11px] font-medium text-[var(--ps-warn-text)] sm:text-right">
                  Agrega al menos 1 producto
                </span>
              ) : null}
              <Button
                type="button"
                variant="primary"
                disabled={!canSave}
                onClick={() => void handleSaveQuote()}
                className="w-full sm:w-auto"
              >
                {submitting
                  ? "Guardando…"
                  : mode === "edit"
                    ? "Guardar cambios"
                    : "Guardar cotización"}
              </Button>
            </div>
          </div>
        </aside>
      </div>
      {discountModal}
    </>
  );

  if (inModal) return builderContent;

  return (
    <AppShell
      title={
        mode === "edit" && quoteNumber
          ? `Editar ${quoteNumber}`
          : "Nueva cotización"
      }
      subtitle={
        mode === "edit"
          ? "Actualiza productos, descuentos o cliente mientras no esté convertida"
          : "Agrega productos al instante y revisa los totales dobles (cliente opcional)"
      }
      bcvIndicator={bcvIndicator}
      userName={userName}
      userRole={userRole}
      headerActions={
        <Link href={mode === "edit" && quoteId ? `/cotizaciones/${quoteId}` : "/cotizaciones"}>
          <Button size="sm" variant="secondary" className="gap-1.5">
            <ArrowLeft className="h-4 w-4" />
            <span>{mode === "edit" ? "Volver al detalle" : "Volver al listado"}</span>
          </Button>
        </Link>
      }
    >
      {builderContent}
    </AppShell>
  );
}
