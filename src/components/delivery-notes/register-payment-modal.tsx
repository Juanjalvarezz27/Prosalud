"use client";

import * as React from "react";
import { AlertTriangle, CheckCircle2, Plus, Trash2, Wallet } from "lucide-react";
import { Badge, Button, Modal, Select } from "@/src/components/ui";
import type { PaymentMethodType, PaymentMode } from "@/src/generated/prisma/client";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import type { DeliveryNoteDetail } from "@/src/lib/delivery-notes/queries";
import { formatBs, formatNumberVe, formatUsd } from "@/src/lib/format";
import {
  calculateCashUsdNeededForRemainingRef,
  centsToDecimalString,
  convertRefCentsToBsCents,
  parseCents,
  parseRate,
} from "@/src/lib/money";
import { notify } from "@/src/lib/notify";
import {
  calculatePaymentAllocation,
  type PayableNoteLine,
} from "@/src/lib/payments/calculator";
import { validatePaymentMethods } from "@/src/lib/payments/validation";

interface MethodDraftRow {
  id: string;
  method: PaymentMethodType;
  amount: string;
  reference: string;
}

export interface RegisterPaymentModalProps {
  note: DeliveryNoteDetail;
  open: boolean;
  bcvIndicator?: BcvIndicatorData;
  onClose: () => void;
  onPaid: () => void;
}

export interface PaymentCollectionFormProps {
  note: DeliveryNoteDetail;
  active?: boolean;
  bcvIndicator?: BcvIndicatorData;
  onPaid: () => void;
  submitLabel?: string;
  renderContainer?: (
    content: React.ReactNode,
    actions: { canSubmit: boolean; submitting: boolean; submit: () => void }
  ) => React.ReactNode;
}

type LineChoice = "pending" | "cash" | "bs" | "bs_foraneo";

const METHOD_LABELS: Record<PaymentMethodType, string> = {
  CASH_USD: "Dólares ($)",
  TRANSFER_BS: "Transferencia (Bs.)",
  MOBILE_PAYMENT_BS: "Pago Móvil (Bs.)",
};

interface PaymentDraftState {
  key: string;
  mode: PaymentMode;
  lineChoices: Record<string, LineChoice>;
  bsMethodsDraft: MethodDraftRow[];
  amountMethods: MethodDraftRow[];
  manualCashOrder: boolean;
  selectedCashLineIds: string[];
}

function createInitialPaymentDraft(key: string): PaymentDraftState {
  return {
    key,
    mode: "BY_PRODUCTS",
    lineChoices: {},
    bsMethodsDraft: [
      { id: "bs-1", method: "MOBILE_PAYMENT_BS", amount: "", reference: "" },
    ],
    amountMethods: [{ id: "m-1", method: "CASH_USD", amount: "", reference: "" }],
    manualCashOrder: false,
    selectedCashLineIds: [],
  };
}

// Formulario reutilizable de cobro por productos o por monto con medios combinados (7.3, 7.4, 7.5)
export function PaymentCollectionForm({
  note,
  active = true,
  bcvIndicator,
  onPaid,
  submitLabel,
  renderContainer,
}: PaymentCollectionFormProps) {
  const [submitting, setSubmitting] = React.useState(false);

  const pendingLines = React.useMemo<PayableNoteLine[]>(
    () =>
      note.items
        .filter((i) => i.pendingRefBalance > 0)
        .map((i) => ({
          id: i.id,
          lineOrder: i.lineOrder,
          description: i.description,
          totalRefCents: parseCents(i.totalRef.toFixed(2)),
          totalDivisasCents: parseCents(i.totalDivisas.toFixed(2)),
          totalRefForaneoCents:
            i.totalRefForaneo != null
              ? parseCents(i.totalRefForaneo.toFixed(2))
              : null,
          pendingRefCents: parseCents(i.pendingRefBalance.toFixed(2)),
        })),
    [note.items]
  );

  const pendingDivisasCents = React.useMemo(
    () =>
      pendingLines.reduce(
        (total, line) =>
          total +
          calculateCashUsdNeededForRemainingRef({
            lineRemainingRefCents: line.pendingRefCents,
            lineTotalRefCents: line.totalRefCents,
            lineTotalDivisasCents: line.totalDivisasCents,
          }),
        0n
      ),
    [pendingLines]
  );

  const draftKey = React.useMemo(
    () =>
      `${note.id}:${active ? "1" : "0"}:${pendingLines
        .map((l) => `${l.id}=${l.pendingRefCents}`)
        .join("|")}`,
    [note.id, active, pendingLines]
  );

  const [draftState, setDraftState] = React.useState<PaymentDraftState>(() =>
    createInitialPaymentDraft(draftKey)
  );

  const effectiveDraft = React.useMemo(
    () =>
      draftState.key === draftKey
        ? draftState
        : createInitialPaymentDraft(draftKey),
    [draftState, draftKey]
  );

  const {
    mode,
    lineChoices,
    bsMethodsDraft,
    amountMethods,
    manualCashOrder,
    selectedCashLineIds,
  } = effectiveDraft;

  const updateDraftField = React.useCallback(
    <K extends keyof Omit<PaymentDraftState, "key">>(
      field: K,
      updater: React.SetStateAction<PaymentDraftState[K]>
    ) => {
      setDraftState((prev) => {
        const base =
          prev.key === draftKey ? prev : createInitialPaymentDraft(draftKey);
        const nextValue =
          typeof updater === "function"
            ? (updater as (curr: PaymentDraftState[K]) => PaymentDraftState[K])(
                base[field]
              )
            : updater;
        return { ...base, [field]: nextValue };
      });
    },
    [draftKey]
  );

  const [submitIdempotencyKey, setSubmitIdempotencyKey] = React.useState<string | null>(null);

  const setMode = React.useCallback(
    (u: React.SetStateAction<PaymentMode>) => updateDraftField("mode", u),
    [updateDraftField]
  );
  const setLineChoices = React.useCallback(
    (u: React.SetStateAction<Record<string, LineChoice>>) =>
      updateDraftField("lineChoices", u),
    [updateDraftField]
  );
  const setBsMethodsDraft = React.useCallback(
    (u: React.SetStateAction<MethodDraftRow[]>) =>
      updateDraftField("bsMethodsDraft", u),
    [updateDraftField]
  );
  const setAmountMethods = React.useCallback(
    (u: React.SetStateAction<MethodDraftRow[]>) =>
      updateDraftField("amountMethods", u),
    [updateDraftField]
  );
  const setManualCashOrder = React.useCallback(
    (u: React.SetStateAction<boolean>) => updateDraftField("manualCashOrder", u),
    [updateDraftField]
  );
  const setSelectedCashLineIds = React.useCallback(
    (u: React.SetStateAction<string[]>) =>
      updateDraftField("selectedCashLineIds", u),
    [updateDraftField]
  );

  const rateScaled = React.useMemo(() => {
    if (!bcvIndicator?.hasRate || !bcvIndicator.value) return null;
    try {
      const r = parseRate(bcvIndicator.value);
      return r > 0n ? r : null;
    } catch {
      return null;
    }
  }, [bcvIndicator]);

  const cashLineIds = React.useMemo(
    () => pendingLines.filter((l) => lineChoices[l.id] === "cash").map((l) => l.id),
    [pendingLines, lineChoices]
  );
  const bsLineIds = React.useMemo(
    () => pendingLines.filter((l) => lineChoices[l.id] === "bs").map((l) => l.id),
    [pendingLines, lineChoices]
  );
  const bsForaneoLineIds = React.useMemo(
    () =>
      pendingLines
        .filter((l) => lineChoices[l.id] === "bs_foraneo")
        .map((l) => l.id),
    [pendingLines, lineChoices]
  );

  const preview = React.useMemo(() => {
    if (!rateScaled) {
      return { ok: false as const, error: "No hay tasa BCV registrada para calcular el cobro." };
    }

    if (mode === "BY_PRODUCTS") {
      if (
        cashLineIds.length === 0 &&
        bsLineIds.length === 0 &&
        bsForaneoLineIds.length === 0
      ) {
        return {
          ok: false as const,
          silent: true,
          error:
            "Selecciona al menos un producto en Dólares ($), Bolívares Ref. o Bolívares Foráneo.",
        };
      }

      const calc = calculatePaymentAllocation({
        lines: pendingLines,
        bcvRate: rateScaled,
        input: {
          mode: "BY_PRODUCTS",
          cashUsdLineIds: cashLineIds,
          bsLineIds,
          bsForaneoLineIds,
        },
      });

      if (!calc.ok) return calc;

      const builtMethods: Array<{
        method: PaymentMethodType;
        amount: string;
        reference?: string | null;
      }> = [];
      if (calc.totalCashUsdCents > 0n) {
        builtMethods.push({
          method: "CASH_USD",
          amount: centsToDecimalString(calc.totalCashUsdCents),
        });
      }
      if (calc.totalBsCents > 0n) {
        const rows =
          bsMethodsDraft.length === 1 && !bsMethodsDraft[0].amount.trim()
            ? [
                {
                  ...bsMethodsDraft[0],
                  amount: centsToDecimalString(calc.totalBsCents),
                },
              ]
            : bsMethodsDraft;

        for (const r of rows) {
          builtMethods.push({
            method: r.method,
            amount: r.amount,
            reference: r.reference,
          });
        }
      }

      const methodCheck = validatePaymentMethods(builtMethods);
      if (!methodCheck.ok) {
        return { ok: false as const, error: methodCheck.error, calc };
      }
      if (calc.totalBsCents > 0n && methodCheck.bsCents !== calc.totalBsCents) {
        return {
          ok: false as const,
          error: `La suma en Bolívares (${formatBs(methodCheck.bsCents)}) debe coincidir con ${formatBs(calc.totalBsCents)}.`,
          calc,
        };
      }

      return { ok: true as const, calc, methods: builtMethods };
    }

    const nonEmptyRows = amountMethods.filter((r) => r.amount.trim() !== "");
    if (nonEmptyRows.length === 0) {
      return {
        ok: false as const,
        silent: true,
        error: "Ingresa al menos un monto de pago.",
      };
    }

    // Calcula la vista previa reactiva con los montos ingresados, incluso antes de completar la referencia
    let rawCashUsdCents = 0n;
    let rawBsCents = 0n;
    let amountsValid = true;
    for (const r of nonEmptyRows) {
      try {
        const parsed = parseCents(r.amount);
        if (parsed <= 0n) {
          amountsValid = false;
          break;
        }
        if (r.method === "CASH_USD") {
          rawCashUsdCents += parsed;
        } else {
          rawBsCents += parsed;
        }
      } catch {
        amountsValid = false;
        break;
      }
    }

    const previewCalc = amountsValid
      ? calculatePaymentAllocation({
          lines: pendingLines,
          bcvRate: rateScaled,
          input: {
            mode: "BY_AMOUNT",
            cashUsdCents: rawCashUsdCents,
            bsCents: rawBsCents,
            selectedCashLineIds: manualCashOrder ? selectedCashLineIds : undefined,
          },
        })
      : null;

    const methodCheck = validatePaymentMethods(
      nonEmptyRows.map((r) => ({
        method: r.method,
        amount: r.amount,
        reference: r.reference,
      }))
    );
    if (!methodCheck.ok) {
      return {
        ok: false as const,
        error: methodCheck.error,
        ...(previewCalc && previewCalc.ok ? { calc: previewCalc } : {}),
      };
    }

    const calc =
      previewCalc ??
      calculatePaymentAllocation({
        lines: pendingLines,
        bcvRate: rateScaled,
        input: {
          mode: "BY_AMOUNT",
          cashUsdCents: methodCheck.cashUsdCents,
          bsCents: methodCheck.bsCents,
          selectedCashLineIds: manualCashOrder ? selectedCashLineIds : undefined,
        },
      });

    if (!calc.ok) return calc;

    return {
      ok: true as const,
      calc,
      methods: nonEmptyRows.map((r) => ({
        method: r.method,
        amount: r.amount,
        reference: r.method === "CASH_USD" ? null : r.reference,
      })),
    };
  }, [
    rateScaled,
    mode,
    pendingLines,
    cashLineIds,
    bsLineIds,
    bsForaneoLineIds,
    bsMethodsDraft,
    amountMethods,
    manualCashOrder,
    selectedCashLineIds,
  ]);

  const displayCalc = preview.ok
    ? preview.calc
    : "calc" in preview
      ? preview.calc
      : null;

  const handleSubmit = React.useCallback(async () => {
    if (!preview.ok || submitting) return;
    setSubmitting(true);

    try {
      const idempotencyKey = submitIdempotencyKey ?? crypto.randomUUID();
      if (!submitIdempotencyKey) {
        setSubmitIdempotencyKey(idempotencyKey);
      }
      const res = await fetch(`/api/delivery-notes/${note.id}/payments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          mode,
          methods: preview.methods,
          cashUsdLineIds: mode === "BY_PRODUCTS" ? cashLineIds : undefined,
          bsLineIds: mode === "BY_PRODUCTS" ? bsLineIds : undefined,
          bsForaneoLineIds:
            mode === "BY_PRODUCTS" ? bsForaneoLineIds : undefined,
          selectedCashLineIds:
            mode === "BY_AMOUNT" && manualCashOrder ? selectedCashLineIds : undefined,
        }),
      });

      const data = (await res.json().catch(() => null)) as {
        payment?: { newPendingRefBalance: string; status: string };
        error?: string;
      } | null;

      if (!res.ok || !data?.payment) {
        if (res.status >= 400 && res.status < 500) {
          setSubmitIdempotencyKey(null);
        }
        notify.error(data?.error ?? "No se pudo registrar el pago.");
        return;
      }
      setSubmitIdempotencyKey(null);

      notify.success(
        data.payment.status === "PAID"
          ? `Nota N° ${note.noteNumber} pagada en su totalidad`
          : `Abono registrado en Nota N° ${note.noteNumber}`
      );
      onPaid();
    } catch {
      notify.error("Error de conexión al registrar el pago.");
    } finally {
      setSubmitting(false);
    }
  }, [
    bsLineIds,
    bsForaneoLineIds,
    cashLineIds,
    manualCashOrder,
    mode,
    note.id,
    note.noteNumber,
    onPaid,
    preview,
    selectedCashLineIds,
    submitIdempotencyKey,
    submitting,
  ]);

  const handleSubmitAction = React.useCallback(() => {
    void handleSubmit();
  }, [handleSubmit]);

  const content = (
    <div className="space-y-5">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="sm:col-span-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white p-3.5 tabular-nums">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ps-text-secondary)]">
              Saldo por cobrar
            </p>
            <div className="mt-2 grid grid-cols-2 divide-x divide-[var(--ps-border)] rounded-[var(--ps-radius-sm)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)]">
              <div className="px-3 py-2">
                <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                  En efectivo $
                </p>
                <p className="mt-0.5 text-base font-bold text-[var(--ps-green-800)]">
                  {formatUsd(pendingDivisasCents)}
                </p>
              </div>
              <div className="px-3 py-2">
                <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                  o en Bs. ($ ref.)
                </p>
                <p className="mt-0.5 text-base font-bold text-[var(--ps-teal-800)]">
                  {rateScaled
                    ? formatBs(
                        convertRefCentsToBsCents(
                          parseCents(note.pendingRefBalance.toFixed(2)),
                          rateScaled
                        )
                      )
                    : `${formatUsd(parseCents(note.pendingRefBalance.toFixed(2)))} ref.`}
                </p>
                {rateScaled ? (
                  <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                    {formatUsd(parseCents(note.pendingRefBalance.toFixed(2)))} ref.
                  </p>
                ) : null}
              </div>
            </div>
          </div>
          <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white p-3.5 tabular-nums">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--ps-text-secondary)]">
              Tasa BCV vigente
            </p>
            <p className="mt-1 text-base font-bold text-[var(--ps-text)]">
              {bcvIndicator?.hasRate && bcvIndicator.value
                ? `${formatNumberVe(bcvIndicator.value, 2)} Bs/$`
                : "Sin tasa"}
            </p>
            {bcvIndicator?.hasRate ? (
              <p className="text-[11px] text-[var(--ps-text-secondary)]">
                {bcvIndicator.formattedDate}
              </p>
            ) : null}
          </div>
        </div>

        {!bcvIndicator?.hasRate ? (
          <div className="flex items-start gap-2.5 rounded-[var(--ps-radius-md)] border border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)] p-3 text-xs text-[var(--ps-warn-text)]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>Se requiere una tasa BCV registrada para calcular equivalencias en Bolívares.</p>
          </div>
        ) : null}

        {/* Selector de modo */}
        <div
          role="group"
          aria-label="Modo de cobro"
          className="grid grid-cols-2 gap-1.5 rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-[var(--ps-inset)] p-1.5"
        >
          <button
            type="button"
            aria-pressed={mode === "BY_PRODUCTS"}
            onClick={() => setMode("BY_PRODUCTS")}
            className={`rounded-[var(--ps-radius-md)] px-3 py-2.5 text-xs font-semibold transition sm:text-sm ${
              mode === "BY_PRODUCTS"
              ? "border border-[var(--ps-teal-border)] bg-white text-[var(--ps-teal-700)] shadow-[var(--ps-shadow-1)]"
                : "text-[var(--ps-text-secondary)] hover:text-[var(--ps-text)]"
            }`}
          >
            Elegir por producto
          </button>
          <button
            type="button"
            aria-pressed={mode === "BY_AMOUNT"}
            onClick={() => setMode("BY_AMOUNT")}
            className={`rounded-[var(--ps-radius-md)] px-3 py-2.5 text-xs font-semibold transition sm:text-sm ${
              mode === "BY_AMOUNT"
              ? "border border-[var(--ps-teal-border)] bg-white text-[var(--ps-teal-700)] shadow-[var(--ps-shadow-1)]"
                : "text-[var(--ps-text-secondary)] hover:text-[var(--ps-text)]"
            }`}
          >
            Abonar por monto
          </button>
        </div>

        {mode === "BY_PRODUCTS" ? (
          <div className="space-y-3.5">
            <p className="text-xs font-medium text-[var(--ps-text-secondary)]">
              Selecciona manualmente cómo paga cada producto:
            </p>

            <div className="space-y-2.5">
              {pendingLines.map((line) => {
                const choice = lineChoices[line.id] ?? "pending";
                const cashNeeded = calculateCashUsdNeededForRemainingRef({
                  lineRemainingRefCents: line.pendingRefCents,
                  lineTotalRefCents: line.totalRefCents,
                  lineTotalDivisasCents: line.totalDivisasCents,
                });
                const bsNeeded = rateScaled
                  ? convertRefCentsToBsCents(line.pendingRefCents, rateScaled)
                  : null;
                const hasForaneo =
                  line.totalRefForaneoCents !== null &&
                  line.totalRefForaneoCents !== undefined &&
                  line.totalRefForaneoCents > 0n;
                const foraneoRefNeeded = hasForaneo
                  ? calculateCashUsdNeededForRemainingRef({
                      lineRemainingRefCents: line.pendingRefCents,
                      lineTotalRefCents: line.totalRefCents,
                      lineTotalDivisasCents: line.totalRefForaneoCents!,
                    })
                  : null;
                const bsForaneoNeeded =
                  rateScaled && foraneoRefNeeded !== null
                    ? convertRefCentsToBsCents(foraneoRefNeeded, rateScaled)
                    : null;

                return (
                  <div
                    key={line.id}
                    className="space-y-3.5 rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-3.5 shadow-[var(--ps-shadow-1)]"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[var(--ps-text)]">
                        {line.description}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <button
                        type="button"
                        aria-pressed={choice === "pending"}
                        onClick={() =>
                          setLineChoices((prev) => ({ ...prev, [line.id]: "pending" }))
                        }
                        className={`col-span-2 flex items-center justify-between rounded-[var(--ps-radius-md)] border px-3 py-2 text-left text-xs font-semibold transition sm:col-span-1 sm:block sm:px-2.5 sm:text-center ${
                          choice === "pending"
                            ? "border-[var(--ps-muted-border)] bg-[var(--ps-muted-bg)] text-[var(--ps-muted-text)] shadow-xs"
                            : "border-[var(--ps-border)] bg-white/60 text-[var(--ps-text-secondary)] hover:bg-white"
                        }`}
                      >
                        <span className="flex items-center gap-1 sm:justify-center">
                          {choice === "pending" ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0 sm:h-3 sm:w-3" /> : null}
                          Pendiente
                        </span>
                        <span className="text-[11px] font-normal text-[var(--ps-text-secondary)] sm:mt-0.5 sm:block sm:text-[10px]">
                          No cobrar hoy
                        </span>
                      </button>

                      <button
                        type="button"
                        aria-pressed={choice === "cash"}
                        onClick={() =>
                          setLineChoices((prev) => ({
                            ...prev,
                            [line.id]:
                              prev[line.id] === "cash" ? "pending" : "cash",
                          }))
                        }
                        className={`rounded-[var(--ps-radius-md)] border px-2.5 py-2.5 text-center text-xs font-semibold transition sm:py-2 ${
                          choice === "cash"
                            ? "border-[var(--ps-green-border)] bg-[var(--ps-green-soft)] text-[var(--ps-green-800)] shadow-xs"
                            : "border-[var(--ps-border)] bg-white/60 text-[var(--ps-text-secondary)] hover:bg-white"
                        }`}
                      >
                        <span className="flex items-center justify-center gap-1">
                          {choice === "cash" ? <CheckCircle2 className="h-3 w-3 shrink-0" /> : null}
                          Dólares ($)
                        </span>
                        <span className="mt-1 block whitespace-nowrap text-sm font-bold tabular-nums sm:mt-0.5 sm:text-[13px]">
                          {formatUsd(cashNeeded)}
                        </span>
                      </button>

                      <button
                        type="button"
                        aria-pressed={choice === "bs"}
                        onClick={() =>
                          setLineChoices((prev) => ({
                            ...prev,
                            [line.id]:
                              prev[line.id] === "bs" ? "pending" : "bs",
                          }))
                        }
                        className={`rounded-[var(--ps-radius-md)] border px-2.5 py-2.5 text-center text-xs font-semibold transition sm:py-2 ${
                          choice === "bs"
                            ? "border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] text-[var(--ps-teal-800)] shadow-xs"
                            : "border-[var(--ps-border)] bg-white/60 text-[var(--ps-text-secondary)] hover:bg-white"
                        }`}
                      >
                        <span className="flex items-center justify-center gap-1">
                          {choice === "bs" ? <CheckCircle2 className="h-3 w-3 shrink-0" /> : null}
                          <span>Bs. Ref ({formatUsd(line.pendingRefCents)})</span>
                        </span>
                        <span className="mt-1 block whitespace-nowrap text-sm font-bold tabular-nums sm:mt-0.5 sm:text-[13px]">
                          {bsNeeded ? formatBs(bsNeeded) : "—"}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={!hasForaneo}
                        aria-pressed={choice === "bs_foraneo"}
                        onClick={() =>
                          setLineChoices((prev) => ({
                            ...prev,
                            [line.id]:
                              prev[line.id] === "bs_foraneo"
                                ? "pending"
                                : "bs_foraneo",
                          }))
                        }
                        className={`col-span-2 rounded-[var(--ps-radius-md)] border px-2.5 py-2.5 text-center text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 sm:col-span-1 sm:py-2 ${
                          choice === "bs_foraneo"
                            ? "border-indigo-300 bg-indigo-50 text-indigo-800 shadow-xs"
                            : "border-[var(--ps-border)] bg-white/60 text-[var(--ps-text-secondary)] hover:bg-white"
                        }`}
                      >
                        <span className="flex items-center justify-center gap-1">
                          {choice === "bs_foraneo" ? (
                            <CheckCircle2 className="h-3 w-3 shrink-0" />
                          ) : null}
                          <span>
                            {foraneoRefNeeded !== null
                              ? `Bs. Foráneo (${formatUsd(foraneoRefNeeded)})`
                              : "Bs. Foráneo"}
                          </span>
                        </span>
                        <span className="mt-1 block whitespace-nowrap text-sm font-bold tabular-nums sm:mt-0.5 sm:text-[13px]">
                          {hasForaneo
                            ? bsForaneoNeeded
                              ? formatBs(bsForaneoNeeded)
                              : "—"
                            : "Sin precio"}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {displayCalc && displayCalc.totalBsCents > 0n ? (
              <div className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/35 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--ps-teal-800)]">
                    Medio de pago en Bolívares ({formatBs(displayCalc.totalBsCents)})
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setBsMethodsDraft((prev) => [
                        ...prev,
                        {
                          id: `bs-${Date.now()}`,
                          method: "TRANSFER_BS",
                          amount: "",
                          reference: "",
                        },
                      ])
                    }
                    className="gap-1"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Dividir pago
                  </Button>
                </div>

                {bsMethodsDraft.map((row, idx) => (
                  <div
                    key={row.id}
                    className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_135px_1fr_auto]"
                  >
                    <Select
                      aria-label="Medio en Bolívares"
                      value={row.method}
                      onChange={(e) =>
                        setBsMethodsDraft((prev) =>
                          prev.map((r) =>
                            r.id === row.id
                              ? { ...r, method: e.target.value as PaymentMethodType }
                              : r
                          )
                        )
                      }
                      options={[
                        { value: "MOBILE_PAYMENT_BS", label: "Pago Móvil (Bs.)" },
                        { value: "TRANSFER_BS", label: "Transferencia (Bs.)" },
                      ]}
                    />
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder={
                        bsMethodsDraft.length === 1
                          ? centsToDecimalString(displayCalc.totalBsCents)
                          : "Monto Bs."
                      }
                      value={
                        bsMethodsDraft.length === 1 && !row.amount
                          ? centsToDecimalString(displayCalc.totalBsCents)
                          : row.amount
                      }
                      onChange={(e) =>
                        setBsMethodsDraft((prev) =>
                          prev.map((r) =>
                            r.id === row.id ? { ...r, amount: e.target.value } : r
                          )
                        )
                      }
                      className="h-11 rounded-lg border border-[var(--ps-border)] bg-white px-2.5 text-xs font-semibold tabular-nums"
                    />
                    <input
                      type="text"
                      maxLength={30}
                      placeholder="Referencia obligatoria (4-30)"
                      value={row.reference}
                      onChange={(e) =>
                        setBsMethodsDraft((prev) =>
                          prev.map((r) =>
                            r.id === row.id ? { ...r, reference: e.target.value } : r
                          )
                        )
                      }
                      className="h-11 rounded-lg border border-[var(--ps-border)] bg-white px-2.5 text-xs font-medium"
                    />
                    {idx > 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setBsMethodsDraft((prev) =>
                            prev.filter((r) => r.id !== row.id)
                          )
                        }
                      >
                        <Trash2 className="h-4 w-4 text-[var(--ps-danger-text)]" />
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-[var(--ps-text-secondary)]">
                Combina Dólares ($) y/o Bolívares (Bs.) en un mismo abono:
              </p>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() =>
                  setAmountMethods((prev) => [
                    ...prev,
                    {
                      id: `m-${Date.now()}`,
                      method: "MOBILE_PAYMENT_BS",
                      amount: "",
                      reference: "",
                    },
                  ])
                }
                className="gap-1"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar otro medio
              </Button>
            </div>

            <div className="space-y-3">
              {amountMethods.map((row, idx) => {
                const isCash = row.method === "CASH_USD";
                return (
                  <div
                    key={row.id}
                    className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-3.5 shadow-[var(--ps-shadow-1)]"
                  >
                    <div
                      className={`grid grid-cols-1 gap-3 ${
                        isCash
                          ? idx > 0
                            ? "sm:grid-cols-[1fr_180px_auto]"
                            : "sm:grid-cols-[1fr_180px]"
                          : idx > 0
                          ? "sm:grid-cols-[180px_140px_1fr_auto]"
                          : "sm:grid-cols-[180px_140px_1fr]"
                      } sm:items-end`}
                    >
                      <label className="block space-y-1">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--ps-text-secondary)]">
                          Medio de pago
                        </span>
                        <Select
                          aria-label="Tipo de medio de pago"
                          value={row.method}
                          onChange={(e) =>
                            setAmountMethods((prev) =>
                              prev.map((r) =>
                                r.id === row.id
                                  ? {
                                      ...r,
                                      method: e.target.value as PaymentMethodType,
                                      reference:
                                        e.target.value === "CASH_USD"
                                          ? ""
                                          : r.reference,
                                    }
                                  : r
                              )
                            )
                          }
                          options={(Object.keys(METHOD_LABELS) as PaymentMethodType[]).map(
                            (method) => ({
                              value: method,
                              label: METHOD_LABELS[method],
                            })
                          )}
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-[var(--ps-text-secondary)]">
                          <span>{isCash ? "Monto ($)" : "Monto (Bs.)"}</span>
                          <button
                            type="button"
                            onClick={() => handleFillRemainingForRow(row.id)}
                            className="cursor-pointer font-semibold normal-case tracking-normal text-[var(--ps-teal-700)] hover:underline"
                          >
                            Completar
                          </button>
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder={isCash ? "Ej. 50,00" : "Ej. 800,00"}
                          value={row.amount}
                          onChange={(e) =>
                            setAmountMethods((prev) =>
                              prev.map((r) =>
                                r.id === row.id ? { ...r, amount: e.target.value } : r
                              )
                            )
                          }
                          className="h-11 w-full rounded-xl border border-[var(--ps-border)] bg-white px-3 text-sm font-semibold tabular-nums text-[var(--ps-text)]"
                        />
                      </label>

                      {!isCash ? (
                        <label className="block space-y-1">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--ps-text-secondary)]">
                            Referencia (4–30)
                          </span>
                          <input
                            type="text"
                            maxLength={30}
                            placeholder="Ej. 123456"
                            value={row.reference}
                            onChange={(e) =>
                              setAmountMethods((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? { ...r, reference: e.target.value }
                                    : r
                                )
                              )
                            }
                            className="h-11 w-full rounded-xl border border-[var(--ps-border)] bg-white px-3 text-xs font-medium text-[var(--ps-text)]"
                          />
                        </label>
                      ) : null}

                      {idx > 0 ? (
                        <div className="flex justify-end sm:pb-0.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label="Quitar medio de pago"
                            onClick={() =>
                              setAmountMethods((prev) =>
                                prev.filter((r) => r.id !== row.id)
                              )
                            }
                          >
                            <Trash2 className="h-4 w-4 text-[var(--ps-danger-text)]" />
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>

            {amountMethods.some(
              (r) => r.method === "CASH_USD" && r.amount.trim() !== ""
            ) ? (
              <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--ps-text)]">
                    ¿A qué productos se aplica el abono en Dólares ($)?
                  </span>
                  <div className="inline-flex rounded-lg border border-[var(--ps-border)] bg-[var(--ps-inset)] p-0.5">
                    <button
                      type="button"
                      onClick={() => setManualCashOrder(false)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                        !manualCashOrder ? "bg-white shadow-xs" : "text-[var(--ps-text-secondary)]"
                      }`}
                    >
                      En orden (defecto)
                    </button>
                    <button
                      type="button"
                      onClick={() => setManualCashOrder(true)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                        manualCashOrder ? "bg-white shadow-xs" : "text-[var(--ps-text-secondary)]"
                      }`}
                    >
                      Elegir manualmente
                    </button>
                  </div>
                </div>

                {manualCashOrder ? (
                  <div className="flex flex-wrap gap-2">
                    {pendingLines.map((line) => {
                      const active = selectedCashLineIds.includes(line.id);
                      return (
                        <button
                          key={line.id}
                          type="button"
                          onClick={() =>
                            setSelectedCashLineIds((prev) =>
                              active
                                ? prev.filter((id) => id !== line.id)
                                : [...prev, line.id]
                            )
                          }
                          className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                            active
                              ? "border-[var(--ps-green-border)] bg-[var(--ps-green-soft)] text-[var(--ps-green-800)]"
                              : "border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] text-[var(--ps-text-secondary)]"
                          }`}
                        >
                          {line.description} ({formatUsd(line.pendingRefCents)})
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        )}

        {displayCalc ? (
          <div
            aria-live="polite"
            className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
          >
            <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)]/50 p-3 tabular-nums">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--ps-green-800)]">
                Recibido hoy
              </span>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                {displayCalc.totalCashUsdCents > 0n ? (
                  <span className="text-base font-bold text-[var(--ps-green-800)]">
                    {formatUsd(displayCalc.totalCashUsdCents)}
                  </span>
                ) : null}
                {displayCalc.totalBsCents > 0n ? (
                  <span className="text-base font-bold text-[var(--ps-teal-700)]">
                    {formatBs(displayCalc.totalBsCents)}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-[11px] text-[var(--ps-text-secondary)]">
                Reduce{" "}
                <strong>
                  {formatUsd(displayCalc.totalRefCanceledCents)} ref.
                </strong>{" "}
                del saldo
              </p>
            </div>

            {displayCalc.newNotePendingRefCents === 0n ? (
              <div className="flex items-center gap-2.5 rounded-[var(--ps-radius-md)] border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)]/60 p-3">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--ps-green-800)]" />
                <div>
                  <p className="text-xs font-bold text-[var(--ps-green-800)]">
                    Nota pagada por completo
                  </p>
                  <p className="text-[11px] text-[var(--ps-green-800)]/90">
                    Saldo final: $0,00
                  </p>
                </div>
              </div>
            ) : (
              <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)]/70 p-3 tabular-nums">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--ps-warn-text)]">
                    Saldo después del abono
                  </span>
                  <Badge variant="warning">Parcial</Badge>
                </div>
                <div className="mt-2 grid grid-cols-2 divide-x divide-[var(--ps-warn-border)]">
                  <div className="min-w-0 pr-3">
                    <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                      En efectivo $
                    </p>
                    <p className="mt-0.5 text-base font-bold leading-tight text-[var(--ps-green-800)]">
                      {formatUsd(displayCalc.newNotePendingDivisasCents)}
                    </p>
                  </div>
                  <div className="min-w-0 pl-3">
                    <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                      o Referencial ($)
                    </p>
                    <p className="mt-0.5 text-base font-bold leading-tight text-[var(--ps-teal-800)]">
                      {formatUsd(displayCalc.newNotePendingRefCents)} ref.
                    </p>
                  </div>
                </div>
                <p className="mt-2 text-[11px] leading-4 text-[var(--ps-text-secondary)]">
                  En Bs. hoy:{" "}
                  <span className="font-semibold text-[var(--ps-text)]">
                    {formatBs(displayCalc.equivalentBsRemainingCents)}
                  </span>
                </p>
              </div>
            )}
          </div>
        ) : null}

        {!preview.ok && !("silent" in preview && preview.silent) ? (
          <p role="alert" className="text-xs font-semibold text-[var(--ps-danger-text)]">
            {preview.error}
          </p>
        ) : null}
    </div>
  );

  if (renderContainer) {
    return (
      <>
        {renderContainer(content, {
          canSubmit: preview.ok,
          submitting,
          submit: handleSubmitAction,
        })}
      </>
    );
  }

  function handleFillRemainingForRow(rowId: string) {
    if (!rateScaled || rateScaled <= 0n) {
      notify.error("No hay tasa BCV registrada para calcular el saldo.");
      return;
    }

    const targetRow = amountMethods.find((r) => r.id === rowId);
    if (!targetRow) return;

    const otherRows = amountMethods.filter(
      (r) => r.id !== rowId && r.amount.trim() !== ""
    );

    let remainingRefCents = pendingLines.reduce(
      (sum, line) => sum + line.pendingRefCents,
      0n
    );
    let remainingDivisasCents = pendingDivisasCents;

    if (otherRows.length > 0) {
      let otherCashUsdCents = 0n;
      let otherBsCents = 0n;

      for (const r of otherRows) {
        let parsed: bigint;
        try {
          parsed = parseCents(r.amount);
        } catch {
          notify.warning("Corrige los otros montos antes de autocompletar.");
          return;
        }
        if (parsed <= 0n) {
          notify.warning("Los otros montos deben ser mayores que 0,00.");
          return;
        }
        if (r.method === "CASH_USD") {
          otherCashUsdCents += parsed;
        } else {
          otherBsCents += parsed;
        }
      }

      const otherCalc = calculatePaymentAllocation({
        lines: pendingLines,
        bcvRate: rateScaled,
        input: {
          mode: "BY_AMOUNT",
          cashUsdCents: otherCashUsdCents,
          bsCents: otherBsCents,
          selectedCashLineIds: manualCashOrder ? selectedCashLineIds : undefined,
        },
      });

      if (!otherCalc.ok) {
        notify.warning(otherCalc.error);
        return;
      }

      remainingRefCents = otherCalc.newNotePendingRefCents;
      remainingDivisasCents = otherCalc.newNotePendingDivisasCents;
    }

    if (remainingRefCents <= 0n) {
      notify.info("El saldo pendiente ya está cubierto por los otros medios.");
      return;
    }

    const fillCents =
      targetRow.method === "CASH_USD"
        ? remainingDivisasCents
        : convertRefCentsToBsCents(remainingRefCents, rateScaled);

    setAmountMethods((prev) =>
      prev.map((r) =>
        r.id === rowId ? { ...r, amount: centsToDecimalString(fillCents) } : r
      )
    );
  }

  return (
    <div className="space-y-5">
      {content}
      <div className="flex items-center justify-center border-t border-[var(--ps-border)] pt-4 sm:justify-end">
        <Button
          size="md"
          variant="primary"
          className="w-full sm:w-auto"
          disabled={!preview.ok || submitting}
          onClick={() => void handleSubmit()}
        >
          <Wallet className="h-4 w-4" aria-hidden="true" />
          <span>
            {submitting
              ? "Registrando…"
              : submitLabel ?? `Confirmar cobro · Nota N° ${note.noteNumber}`}
          </span>
        </Button>
      </div>
    </div>
  );
}

// Modal de cobro directo usado desde el detalle de nota (7.3, 7.4, 7.5)
export function RegisterPaymentModal({
  note,
  open,
  bcvIndicator,
  onClose,
  onPaid,
}: RegisterPaymentModalProps) {
  return (
    <PaymentCollectionForm
      note={note}
      active={open}
      bcvIndicator={bcvIndicator}
      onPaid={() => {
        onPaid();
        onClose();
      }}
      renderContainer={(content, { canSubmit, submitting, submit }) => (
        <Modal
          open={open}
          onClose={() => {
            if (!submitting) onClose();
          }}
          title={`Registrar cobro · Nota N° ${note.noteNumber}`}
          description="Selecciona productos o indica el monto a abonar."
          titleIcon={<Wallet className="h-5 w-5" aria-hidden="true" />}
          size="lg-wide"
          footer={
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={submitting}
                onClick={onClose}
              >
                Cancelar
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={!canSubmit || submitting}
                onClick={submit}
              >
                {submitting ? "Registrando…" : "Confirmar cobro"}
              </Button>
            </>
          }
        >
          {content}
        </Modal>
      )}
    />
  );
}
