"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import { AppShell } from "@/src/components/layout/app-shell";
import { Button, Skeleton } from "@/src/components/ui";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import { cn } from "@/src/lib/cn";
import type { ClientListItem } from "@/src/lib/clients/queries";
import {
  clearLocalDraft,
  loadLocalDraft,
  saveLocalDraft,
} from "@/src/lib/draft-storage";
import { formatBs, formatUsd } from "@/src/lib/format";
import { notify } from "@/src/lib/notify";
import {
  OrderLinesEditor,
  useOrderLinesDraft,
  type QuoteDraftDiscount,
  type QuoteDraftLine,
} from "./order-lines-editor";
import { QuoteClientSelector } from "./quote-client-selector";

export type { QuoteDraftDiscount, QuoteDraftLine };

export interface QuoteBuilderProps {
  mode?: "create" | "edit";
  inModal?: boolean;
  onCreated?: () => void;
  onSaved?: (quote: { id: string; quoteNumber: string }) => void;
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
      <div className="space-y-4 sm:ps-layer-1 sm:rounded-[var(--ps-radius-lg)] sm:p-5">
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

      <div className="space-y-3 sm:ps-layer-1 sm:rounded-[var(--ps-radius-lg)] sm:p-5">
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

// Armador ágil de presupuestos/cotizaciones: 1) Productos, 2) Cliente opcional (5.3 - 5.8)
export function QuoteBuilder({
  mode = "create",
  inModal = false,
  onCreated,
  onSaved,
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
  const [submitting, setSubmitting] = React.useState(false);

  const draft = useOrderLinesDraft({
    initialLines,
    initialGlobalDiscount,
    bcvRateValue: bcvIndicator.value ?? "",
    documentLabel: "la cotización",
  });

  const draftStorageKey = mode === "create" ? "prosalud:draft:quote" : null;
  const restoredRef = React.useRef(false);
  const submitIdempotencyKeyRef = React.useRef<string | null>(null);

  const { setLines, setGlobalDiscountType, setGlobalDiscountValue } = draft;

  React.useEffect(() => {
    if (!draftStorageKey || restoredRef.current) return;
    restoredRef.current = true;
    if (initialLines.length > 0 || initialClient || initialQuickClientName) return;

    const saved = loadLocalDraft<{
      lines?: QuoteDraftLine[];
      selectedClient?: ClientListItem | null;
      quickClientName?: string;
      globalDiscountType?: Parameters<typeof setGlobalDiscountType>[0];
      globalDiscountValue?: string;
    }>(draftStorageKey);

    if (!saved) return;
    const hasContent =
      (saved.lines && saved.lines.length > 0) ||
      Boolean(saved.selectedClient) ||
      Boolean(saved.quickClientName?.trim());
    if (!hasContent) return;

    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (saved.lines?.length) setLines(saved.lines);
      if (saved.selectedClient) setSelectedClient(saved.selectedClient);
      if (saved.quickClientName) setQuickClientName(saved.quickClientName);
      if (saved.globalDiscountType) setGlobalDiscountType(saved.globalDiscountType);
      if (saved.globalDiscountValue) setGlobalDiscountValue(saved.globalDiscountValue);
      notify.info("Se recuperó el borrador de cotización guardado localmente.");
    });
    return () => {
      cancelled = true;
    };
  }, [
    draftStorageKey,
    initialClient,
    initialLines.length,
    initialQuickClientName,
    setGlobalDiscountType,
    setGlobalDiscountValue,
    setLines,
  ]);

  React.useEffect(() => {
    if (!draftStorageKey) return;
    const hasContent =
      draft.lines.length > 0 ||
      Boolean(selectedClient) ||
      Boolean(quickClientName.trim()) ||
      Boolean(draft.globalDiscountValue.trim());

    if (!hasContent) {
      clearLocalDraft(draftStorageKey);
      return;
    }

    saveLocalDraft(draftStorageKey, {
      lines: draft.lines,
      selectedClient,
      quickClientName,
      globalDiscountType: draft.globalDiscountType,
      globalDiscountValue: draft.globalDiscountValue,
    });
  }, [
    draft.globalDiscountType,
    draft.globalDiscountValue,
    draft.lines,
    draftStorageKey,
    quickClientName,
    selectedClient,
  ]);

  React.useEffect(() => {
    if (duplicateWarning) {
      notify.warning(duplicateWarning);
    }
  }, [duplicateWarning]);

  const canSave =
    draft.lines.length > 0 &&
    draft.totals.isValidTotal &&
    bcvIndicator.hasRate &&
    !submitting;

  async function handleSaveQuote() {
    if (draft.lines.length === 0) {
      notify.warning("Agrega al menos un producto con precio completo.");
      return;
    }
    if (!draft.totals.isValidTotal) {
      notify.error(
        draft.totals.discountError ??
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
        lines: draft.lines.map((line) => ({
          productId: line.productId,
          quantity: line.quantity,
          discount: line.discount?.value.trim() ? line.discount : null,
        })),
        globalDiscount: draft.globalDiscountValue.trim()
          ? {
              type: draft.globalDiscountType,
              value: draft.globalDiscountValue.trim(),
            }
          : null,
      };

      const isEditing = mode === "edit" && Boolean(quoteId);
      const url = isEditing ? `/api/quotes/${quoteId}` : "/api/quotes";
      const method = isEditing ? "PATCH" : "POST";
      if (!isEditing && !submitIdempotencyKeyRef.current) {
        submitIdempotencyKeyRef.current = crypto.randomUUID();
      }

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(!isEditing && submitIdempotencyKeyRef.current
            ? { "Idempotency-Key": submitIdempotencyKeyRef.current }
            : {}),
        },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => null)) as {
        quote?: { id: string; quoteNumber: string };
        error?: string;
      } | null;

      if (!res.ok || !data?.quote) {
        if (res.status >= 400 && res.status < 500) {
          submitIdempotencyKeyRef.current = null;
        }
        notify.error(data?.error ?? "No se pudo guardar la cotización.");
        return;
      }
      submitIdempotencyKeyRef.current = null;

      if (draftStorageKey) {
        clearLocalDraft(draftStorageKey);
      }

      notify.success(
        isEditing
          ? `Cotización ${data.quote.quoteNumber} actualizada`
          : `Cotización ${data.quote.quoteNumber} guardada`
      );
      if (onSaved) {
        onSaved(data.quote);
      } else if (isEditing) {
        router.push(`/cotizaciones/${data.quote.id}`);
      } else if (onCreated) {
        onCreated();
      } else {
        router.push(`/cotizaciones?quoteId=${data.quote.id}`);
      }
      router.refresh();
    } catch {
      notify.error("Error de conexión al guardar la cotización.");
    } finally {
      setSubmitting(false);
    }
  }

  const builderContent = (
    <div
      className={cn(
        "space-y-5",
        inModal ? "pb-0" : "pb-48 lg:pb-8"
      )}
    >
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

      {duplicateWarning ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-[var(--ps-radius-lg)] border border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)] p-3.5 text-xs text-[var(--ps-warn-text)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{duplicateWarning}</p>
        </div>
      ) : null}

      {/* 1. Agregar productos y descuentos */}
      <OrderLinesEditor
        stepTitle="1. Agregar productos"
        linesHeading="Líneas en la cotización"
        discountSectionTitle="Descuento global de la cotización"
        emptyDescription="Usa el buscador de arriba para agregar productos con precios completos."
        lines={draft.lines}
        quantityDrafts={draft.quantityDrafts}
        productQuantities={draft.productQuantities}
        totals={draft.totals}
        lineTotalsMap={draft.lineTotalsMap}
        globalDiscountType={draft.globalDiscountType}
        onGlobalDiscountTypeChange={draft.setGlobalDiscountType}
        globalDiscountValue={draft.globalDiscountValue}
        onGlobalDiscountValueChange={draft.setGlobalDiscountValue}
        onAddProduct={draft.handleAddProduct}
        onQuantityChange={draft.handleQuantityChange}
        onClearQuantityDraft={draft.clearQuantityDraft}
        onStepQuantity={draft.handleStepQuantity}
        onLineDiscountChange={draft.handleLineDiscountChange}
        onRemoveLine={draft.handleRemoveLine}
      />

      {/* 2. Cliente o referencia rápida (opcional) */}
      <QuoteClientSelector
        selectedClient={selectedClient}
        onSelectClient={setSelectedClient}
        quickClientName={quickClientName}
        onQuickClientNameChange={setQuickClientName}
        canCreateClient={canCreateClient}
      />

      {/* Hoja inferior flotante de totales dobles y tasa BCV */}
      <aside
        className={cn(
          "rounded-[var(--ps-radius-xl)] border border-[var(--ps-border)] bg-[#edf4f6]/95 p-4 shadow-lg backdrop-blur-xl",
          inModal
            ? "lg:sticky lg:bottom-0 lg:z-20"
            : "fixed inset-x-3 bottom-3 z-30 lg:static lg:inset-auto"
        )}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid grid-cols-2 gap-4 sm:flex sm:items-center sm:gap-0 sm:divide-x sm:divide-[var(--ps-border)]">
            <div className="sm:pr-5">
              <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                Pagando en efectivo $
              </p>
              <p className="text-lg font-bold tabular-nums text-[var(--ps-green-800)]">
                {formatUsd(draft.totals.totalDivisasCents)}
              </p>
            </div>
            <div className="sm:px-5">
              <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                Pagando en Bs ({formatUsd(draft.totals.totalRefCents)} ref.)
              </p>
              <p className="text-lg font-bold tabular-nums text-[var(--ps-teal-700)]">
                {formatBs(draft.totals.totalBsCents)}
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1 sm:pl-5">
              <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                Tasa BCV · {bcvIndicator.formattedDate || "Sin fecha"}
              </p>
              <p className="text-xs font-semibold tabular-nums text-[var(--ps-text)]">
                {bcvIndicator.hasRate ? bcvIndicator.formattedValue : "Pendiente"}
                {draft.hasAnyDiscount ? " · Con descuento" : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-col items-stretch gap-1.5 sm:items-end">
            {draft.lines.length === 0 ? (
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
