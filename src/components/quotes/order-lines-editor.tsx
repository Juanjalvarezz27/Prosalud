"use client";

import * as React from "react";
import { Minus, PackagePlus, Percent, Plus, Trash2, X } from "lucide-react";
import { Badge, Button, EmptyState, Modal } from "@/src/components/ui";
import type { DiscountType } from "@/src/generated/prisma/client";
import type { ProductListItem } from "@/src/lib/catalog/queries";
import { formatNumberVe, formatUsd } from "@/src/lib/format";
import { notify } from "@/src/lib/notify";
import {
  calculateQuoteTotals,
  type CalculatedQuoteTotals,
} from "@/src/lib/quotes/totals";
import {
  canAddProductToQuote,
  MAX_LINE_QUANTITY,
  MAX_QUOTE_LINES,
  MIN_LINE_QUANTITY,
  validateLineQuantity,
} from "@/src/lib/quotes/validation";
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
  priceReferencialForaneo?: string | null;
  quantity: number;
  discount?: QuoteDraftDiscount | null;
}

export interface UseOrderLinesDraftOptions {
  initialLines?: QuoteDraftLine[];
  initialGlobalDiscount?: QuoteDraftDiscount | null;
  bcvRateValue: string;
  documentLabel?: string;
}

// Estado compartido de líneas, cantidades, descuentos y totales dobles para cotizaciones y notas
export function useOrderLinesDraft({
  initialLines = [],
  initialGlobalDiscount = null,
  bcvRateValue,
  documentLabel = "la orden",
}: UseOrderLinesDraftOptions) {
  const [lines, setLines] = React.useState<QuoteDraftLine[]>(initialLines);
  const [quantityDrafts, setQuantityDrafts] = React.useState<Record<string, string>>(
    {}
  );
  const [globalDiscountType, setGlobalDiscountType] =
    React.useState<DiscountType>(initialGlobalDiscount?.type ?? "PERCENTAGE");
  const [globalDiscountValue, setGlobalDiscountValue] = React.useState(
    initialGlobalDiscount?.value ?? ""
  );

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
          priceReferencialForaneo: line.priceReferencialForaneo ?? null,
          discount: line.discount?.value.trim() ? line.discount : null,
        })),
        bcvRateValue,
        globalDiscount
      ),
    [lines, bcvRateValue, globalDiscount]
  );

  const lineTotalsMap = React.useMemo(() => {
    const map = new Map<string, (typeof totals.lines)[number]>();
    for (const item of totals.lines) {
      map.set(item.productId, item);
    }
    return map;
  }, [totals]);

  function clearQuantityDraft(productId: string) {
    setQuantityDrafts((prev) => {
      if (!(productId in prev)) return prev;
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  }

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
        `${nextQuantity} ${nextQuantity === 1 ? "unidad" : "unidades"} en ${documentLabel}: ${product.description}`
      );
      return;
    }

    if (lines.length >= MAX_QUOTE_LINES) {
      notify.warning(
        `No se pueden superar ${MAX_QUOTE_LINES} líneas.`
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
        priceReferencialForaneo: product.priceReferencialForaneo ?? null,
        quantity: 1,
        discount: null,
      },
    ]);
    notify.success(`1 unidad en ${documentLabel}: ${product.description}`);
  }

  function handleQuantityChange(productId: string, rawValue: string) {
    if (rawValue === "") {
      setQuantityDrafts((prev) => ({ ...prev, [productId]: "" }));
      return;
    }

    const validated = validateLineQuantity(rawValue);
    if (!validated.ok) {
      setQuantityDrafts((prev) => ({ ...prev, [productId]: rawValue }));
      notify.warning(validated.error);
      return;
    }

    clearQuantityDraft(productId);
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
    if (next < MIN_LINE_QUANTITY || next > MAX_LINE_QUANTITY) return;

    clearQuantityDraft(productId);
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
    clearQuantityDraft(productId);
    setLines((prev) => prev.filter((line) => line.productId !== productId));
  }

  const hasAnyDiscount =
    totals.globalDiscountRefCents > 0n ||
    totals.lines.some((line) => line.discountRefCents > 0n);

  return {
    lines,
    setLines,
    quantityDrafts,
    productQuantities,
    totals,
    lineTotalsMap,
    globalDiscountType,
    setGlobalDiscountType,
    globalDiscountValue,
    setGlobalDiscountValue,
    hasAnyDiscount,
    clearQuantityDraft,
    handleAddProduct,
    handleQuantityChange,
    handleStepQuantity,
    handleLineDiscountChange,
    handleRemoveLine,
  };
}

export interface OrderLinesEditorProps {
  stepTitle: string;
  linesHeading: string;
  discountSectionTitle: string;
  emptyDescription: string;
  lines: QuoteDraftLine[];
  quantityDrafts: Record<string, string>;
  productQuantities: ReadonlyMap<string, number>;
  totals: CalculatedQuoteTotals;
  lineTotalsMap: ReadonlyMap<string, CalculatedQuoteTotals["lines"][number]>;
  globalDiscountType: DiscountType;
  onGlobalDiscountTypeChange: (type: DiscountType) => void;
  globalDiscountValue: string;
  onGlobalDiscountValueChange: (value: string) => void;
  onAddProduct: (product: ProductListItem) => void;
  onQuantityChange: (productId: string, rawValue: string) => void;
  onClearQuantityDraft: (productId: string) => void;
  onStepQuantity: (productId: string, delta: number) => void;
  onLineDiscountChange: (productId: string, discount: QuoteDraftDiscount | null) => void;
  onRemoveLine: (productId: string) => void;
}

export function OrderLinesEditor({
  stepTitle,
  linesHeading,
  discountSectionTitle,
  emptyDescription,
  lines,
  quantityDrafts,
  productQuantities,
  totals,
  lineTotalsMap,
  globalDiscountType,
  onGlobalDiscountTypeChange,
  globalDiscountValue,
  onGlobalDiscountValueChange,
  onAddProduct,
  onQuantityChange,
  onClearQuantityDraft,
  onStepQuantity,
  onLineDiscountChange,
  onRemoveLine,
}: OrderLinesEditorProps) {
  const [discountModalProductId, setDiscountModalProductId] = React.useState<
    string | null
  >(null);

  const discountModalLine = lines.find(
    (line) => line.productId === discountModalProductId
  );
  const discountModalCalc = discountModalLine
    ? lineTotalsMap.get(discountModalLine.productId)
    : undefined;
  const discountModalType = discountModalLine?.discount?.type ?? "PERCENTAGE";

  const discountModal = (
    <Modal
      open={Boolean(discountModalLine)}
          onClose={() => setDiscountModalProductId(null)}
          title="Descuento del producto"
          description={discountModalLine?.description}
          titleIcon={<Percent className="h-5 w-5" aria-hidden="true" />}
          size="sm"
          footer={
            discountModalLine ? (
              <>
                {discountModalLine.discount?.value.trim() ? (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      onLineDiscountChange(discountModalLine.productId, null);
                      setDiscountModalProductId(null);
                    }}
                    className="gap-1 text-[var(--ps-danger-text)] sm:mr-auto"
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
            ) : undefined
          }
        >
          {discountModalLine ? (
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
                      onLineDiscountChange(discountModalLine.productId, {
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
                      onLineDiscountChange(discountModalLine.productId, {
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
                  placeholder={discountModalType === "PERCENTAGE" ? "Ej. 10" : "Ej. 5,00"}
                  aria-label={`Valor del descuento para ${discountModalLine.description}`}
                  value={discountModalLine.discount?.value ?? ""}
                  onChange={(e) =>
                    onLineDiscountChange(discountModalLine.productId, {
                      type: discountModalType,
                      value: e.target.value,
                    })
                  }
                  className="h-10 w-full rounded-lg border border-[var(--ps-border)] bg-white px-3 text-sm font-semibold tabular-nums text-[var(--ps-text)] focus:border-[var(--ps-teal-700)] focus:outline-none"
                />
              </label>

              {discountModalCalc?.discountError ? (
                <p role="alert" className="text-xs font-medium text-[var(--ps-danger-text)]">
                  {discountModalCalc.discountError}
                </p>
              ) : null}
              {discountModalCalc && discountModalCalc.discountRefCents > 0n ? (
                <div className="flex items-center justify-between gap-3 rounded-lg bg-[var(--ps-warn-bg)] px-3 py-2">
                  <span className="text-xs font-medium text-[var(--ps-text-secondary)]">
                    Descuento aplicado
                  </span>
                  <Badge variant="warning">
                    -{formatUsd(discountModalCalc.discountDivisasCents)} efec. · -
                    {formatUsd(discountModalCalc.discountRefCents)} ref.
                  </Badge>
                </div>
              ) : null}
            </div>
          ) : null}
    </Modal>
  );

  return (
    <>
      <section
        className={`space-y-4 ${
          stepTitle.startsWith("1.") ? "" : "border-t border-[var(--ps-border)] pt-5"
        } sm:border-t-0 sm:ps-layer-1 sm:rounded-[var(--ps-radius-lg)] sm:p-5`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[var(--ps-text)]">
              {stepTitle}
            </h2>
            <p className="text-xs text-[var(--ps-text-secondary)]">
              Solo productos con ambos precios completos pueden agregarse.
            </p>
          </div>
          <span className="text-xs font-semibold tabular-nums text-[var(--ps-text-secondary)]">
            {lines.length} / {MAX_QUOTE_LINES} productos
          </span>
        </div>

        <QuoteProductPicker
          onAddProduct={onAddProduct}
          productQuantities={productQuantities}
          quantityDrafts={quantityDrafts}
          onQuantityChange={onQuantityChange}
          onStepQuantity={onStepQuantity}
        />

        <div className="border-t border-[var(--ps-border)] pt-4 space-y-3">
          <h3 className="text-sm font-semibold text-[var(--ps-text)]">
            {linesHeading} ({lines.length})
          </h3>

          {lines.length === 0 ? (
            <EmptyState
              icon={<PackagePlus className="h-6 w-6" aria-hidden="true" />}
              title="Aún no hay productos agregados"
              description={emptyDescription}
            />
          ) : (
            <div className="space-y-2.5">
              {lines.map((line) => {
                const calc = lineTotalsMap.get(line.productId);
                const isDiscountOpen = discountModalProductId === line.productId;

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
                            onClick={() => setDiscountModalProductId(line.productId)}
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
                              -{formatUsd(calc.discountDivisasCents)} efec. · -
                              {formatUsd(calc.discountRefCents)} ref.
                            </Badge>
                          ) : null}
                          <button
                            type="button"
                            aria-label={`Quitar ${line.description}`}
                            onClick={() => onRemoveLine(line.productId)}
                            className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-xs text-[var(--ps-text-secondary)] transition hover:bg-[var(--ps-danger-bg)] hover:text-[var(--ps-danger-text)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Quitar
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 border-t border-[var(--ps-border)] pt-2.5 md:contents">
                      <div className="md:border-l md:border-[var(--ps-border)] md:pl-4">
                        <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wide text-[var(--ps-text-secondary)]">
                          Cantidad
                        </span>
                        <div className="inline-flex items-center gap-1 rounded-full border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-1">
                          <button
                            type="button"
                            aria-label={`Disminuir cantidad de ${line.description}`}
                            disabled={line.quantity <= MIN_LINE_QUANTITY}
                            onClick={() => onStepQuantity(line.productId, -1)}
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--ps-border)] bg-white text-[var(--ps-text-secondary)] shadow-xs transition hover:border-[var(--ps-teal-700)] hover:text-[var(--ps-teal-700)] disabled:cursor-not-allowed disabled:bg-[var(--ps-surface-subtle)] disabled:text-[var(--ps-muted-text)]"
                          >
                            <Minus aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2.5} />
                          </button>
                          <input
                            type="number"
                            min={MIN_LINE_QUANTITY}
                            max={MAX_LINE_QUANTITY}
                            step={1}
                            aria-label={`Cantidad de ${line.description}`}
                            value={quantityDrafts[line.productId] ?? line.quantity}
                            onChange={(e) =>
                              onQuantityChange(line.productId, e.target.value)
                            }
                            onBlur={() => onClearQuantityDraft(line.productId)}
                            className="h-7 w-9 appearance-none border-0 bg-transparent p-0 text-center text-sm font-semibold tabular-nums text-[var(--ps-text)] focus:outline-none"
                          />
                          <button
                            type="button"
                            aria-label={`Aumentar cantidad de ${line.description}`}
                            disabled={line.quantity >= MAX_LINE_QUANTITY}
                            onClick={() => onStepQuantity(line.productId, 1)}
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--ps-border)] bg-white text-[var(--ps-text-secondary)] shadow-xs transition hover:border-[var(--ps-teal-700)] hover:text-[var(--ps-teal-700)] disabled:cursor-not-allowed disabled:bg-[var(--ps-surface-subtle)] disabled:text-[var(--ps-muted-text)]"
                          >
                            <Plus aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2.5} />
                          </button>
                        </div>
                      </div>

                      <div className="md:border-l md:border-[var(--ps-border)] md:pl-4">
                        <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-[var(--ps-text-secondary)]">
                          Total
                        </p>
                        {calc ? (
                          <div className="grid grid-cols-3 gap-3">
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
                            <div className="border-l border-[var(--ps-border)] pl-3">
                              <span className="text-[10px] text-[var(--ps-text-secondary)]">
                                Foráneo
                              </span>
                              <p className="text-sm font-bold tabular-nums text-indigo-700">
                                {calc.totalForaneoCents !== null
                                  ? formatUsd(calc.totalForaneoCents)
                                  : "—"}
                              </p>
                            </div>
                          </div>
                        ) : null}
                      </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {lines.length > 0 ? (
            <div className="border-t border-[var(--ps-border)] pt-3">
              <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-3 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-semibold text-[var(--ps-text)]">
                    {discountSectionTitle}
                  </h4>
                  <Badge variant="neutral" hideDefaultIcon>
                    Opcional
                  </Badge>
                  {totals.globalDiscountRefCents > 0n ? (
                    <span className="text-xs font-medium tabular-nums text-[var(--ps-teal-700)]">
                      (-{formatUsd(totals.globalDiscountDivisasCents)} efec. · -
                      {formatUsd(totals.globalDiscountRefCents)} ref.)
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                  <div
                    role="group"
                    aria-label="Tipo de descuento global"
                    className="grid grid-cols-2 rounded-lg border border-[var(--ps-border)] bg-white p-1 sm:inline-flex"
                  >
                    <button
                      type="button"
                      aria-pressed={globalDiscountType === "PERCENTAGE"}
                      onClick={() => onGlobalDiscountTypeChange("PERCENTAGE")}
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
                      onClick={() => onGlobalDiscountTypeChange("FIXED_AMOUNT")}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                        globalDiscountType === "FIXED_AMOUNT"
                          ? "bg-[var(--ps-teal-soft)] text-[var(--ps-teal-700)] shadow-xs"
                          : "text-[var(--ps-text-secondary)] hover:text-[var(--ps-text)]"
                      }`}
                    >
                      Monto ($ ref.)
                    </button>
                  </div>

                  <label className="relative block w-full sm:w-36">
                    <span className="sr-only">Valor del descuento global</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label="Valor del descuento global"
                      placeholder={
                        globalDiscountType === "PERCENTAGE" ? "Ej. 10" : "Ej. 15,00"
                      }
                      value={globalDiscountValue}
                      onChange={(e) => onGlobalDiscountValueChange(e.target.value)}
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
                      onClick={() => onGlobalDiscountValueChange("")}
                      className="gap-1"
                    >
                      <X className="h-3.5 w-3.5" />
                      Quitar
                    </Button>
                  ) : null}
                </div>

                {totals.discountError ? (
                  <p role="alert" className="text-xs font-semibold text-[var(--ps-danger-text)]">
                    {totals.discountError}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </section>
      {discountModal}
    </>
  );
}
