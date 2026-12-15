"use client";

import * as React from "react";
import { CheckCircle2, Plus, Trash2, Wallet } from "lucide-react";
import { Badge, Button, Select } from "@/src/components/ui";
import type { PaymentMethodType } from "@/src/generated/prisma/client";
import { formatBs, formatUsd } from "@/src/lib/format";
import {
  centsToDecimalString,
  convertRefCentsToBsCents,
  type Cents,
} from "@/src/lib/money";
import {
  calculatePaymentAllocation,
  type PayableNoteLine,
} from "@/src/lib/payments/calculator";
import type { InitialPaymentPayload } from "@/src/lib/payments/service";
import { validatePaymentMethods } from "@/src/lib/payments/validation";

export type EmissionPaymentPreset =
  | "CREDIT_NONE"
  | "CASH_FULL"
  | "BS_FULL"
  | "BS_FORANEO_FULL"
  | "MIXED_PARTIAL";

interface DraftMethodRow {
  id: string;
  method: PaymentMethodType;
  amount: string;
  reference: string;
}

export interface InitialPaymentLineInput {
  description: string;
  totalRefCents: Cents;
  totalDivisasCents: Cents;
  totalRefForaneoCents?: Cents | null;
}

export interface InitialPaymentEvaluation {
  isValid: boolean;
  error: string | null;
  payload: InitialPaymentPayload | null;
  resultingTerm: "CONTADO" | "CREDITO";
  remainingRefCents: Cents;
  remainingDivisasCents: Cents;
  canceledRefCents: Cents;
}

const PRESET_OPTIONS: Array<{
  id: EmissionPaymentPreset;
  label: string;
  hint: string;
}> = [
  { id: "CREDIT_NONE", label: "A crédito", hint: "Plazo 10 días" },
  { id: "CASH_FULL", label: "Contado $", hint: "Todo efectivo" },
  { id: "BS_FULL", label: "Contado Bs.", hint: "Ref. normal" },
  { id: "BS_FORANEO_FULL", label: "Contado Foráneo", hint: "Bs. foráneo" },
  { id: "MIXED_PARTIAL", label: "Abono / mixto", hint: "Parcial o combinado" },
];

const METHOD_OPTIONS: Array<{ value: PaymentMethodType; label: string }> = [
  { value: "CASH_USD", label: "Efectivo ($)" },
  { value: "MOBILE_PAYMENT_BS", label: "Pago Móvil (Bs.)" },
  { value: "TRANSFER_BS", label: "Transferencia (Bs.)" },
];

export interface InitialPaymentState {
  preset: EmissionPaymentPreset;
  setPreset: React.Dispatch<React.SetStateAction<EmissionPaymentPreset>>;
  bsMethod: "MOBILE_PAYMENT_BS" | "TRANSFER_BS";
  setBsMethod: React.Dispatch<React.SetStateAction<"MOBILE_PAYMENT_BS" | "TRANSFER_BS">>;
  bsReference: string;
  setBsReference: React.Dispatch<React.SetStateAction<string>>;
  mixedRows: DraftMethodRow[];
  setMixedRows: React.Dispatch<React.SetStateAction<DraftMethodRow[]>>;
}

export function useInitialPaymentState(): InitialPaymentState {
  const [preset, setPreset] = React.useState<EmissionPaymentPreset>("CREDIT_NONE");
  const [bsMethod, setBsMethod] = React.useState<"MOBILE_PAYMENT_BS" | "TRANSFER_BS">(
    "MOBILE_PAYMENT_BS"
  );
  const [bsReference, setBsReference] = React.useState("");
  const [mixedRows, setMixedRows] = React.useState<DraftMethodRow[]>([
    { id: "init-1", method: "CASH_USD", amount: "", reference: "" },
  ]);

  return {
    preset,
    setPreset,
    bsMethod,
    setBsMethod,
    bsReference,
    setBsReference,
    mixedRows,
    setMixedRows,
  };
}

export function evaluateInitialPayment(params: {
  state: InitialPaymentState;
  lines: InitialPaymentLineInput[];
  totalRefCents: Cents;
  totalDivisasCents: Cents;
  rateScaled: bigint | null;
}): InitialPaymentEvaluation {
  const { state, lines, totalRefCents, totalDivisasCents, rateScaled } = params;

  if (state.preset === "CREDIT_NONE" || lines.length === 0 || totalRefCents <= 0n) {
    return {
      isValid: true,
      error: null,
      payload: null,
      resultingTerm: "CREDITO",
      remainingRefCents: totalRefCents,
      remainingDivisasCents: totalDivisasCents,
      canceledRefCents: 0n,
    };
  }

  if (!rateScaled || rateScaled <= 0n) {
    return {
      isValid: false,
      error: "No hay tasa BCV registrada para calcular el pago al emitir.",
      payload: null,
      resultingTerm: "CREDITO",
      remainingRefCents: totalRefCents,
      remainingDivisasCents: totalDivisasCents,
      canceledRefCents: 0n,
    };
  }

  const payableLines: PayableNoteLine[] = lines.map((line, index) => ({
    id: `idx_${index}`,
    lineOrder: index,
    description: line.description,
    totalRefCents: line.totalRefCents,
    totalDivisasCents: line.totalDivisasCents,
    totalRefForaneoCents: line.totalRefForaneoCents ?? null,
    pendingRefCents: line.totalRefCents,
  }));

  let rawMethods: Array<{
    method: PaymentMethodType;
    amount: string;
    reference?: string;
  }> = [];

  if (state.preset === "CASH_FULL") {
    rawMethods = [
      {
        method: "CASH_USD",
        amount: centsToDecimalString(totalDivisasCents),
      },
    ];
  } else if (state.preset === "BS_FULL") {
    const fullBsCents = convertRefCentsToBsCents(totalRefCents, rateScaled);
    rawMethods = [
      {
        method: state.bsMethod,
        amount: centsToDecimalString(fullBsCents),
        reference: state.bsReference,
      },
    ];
  } else if (state.preset === "BS_FORANEO_FULL") {
    const missingForaneo = lines.some(
      (line) =>
        line.totalRefForaneoCents === null ||
        line.totalRefForaneoCents === undefined ||
        line.totalRefForaneoCents <= 0n
    );
    if (missingForaneo) {
      return {
        isValid: false,
        error:
          "Todos los productos deben tener Precio Ref. Foráneo para usar Contado Foráneo.",
        payload: null,
        resultingTerm: "CREDITO",
        remainingRefCents: totalRefCents,
        remainingDivisasCents: totalDivisasCents,
        canceledRefCents: 0n,
      };
    }
    const totalForaneoCents = lines.reduce(
      (acc, line) => acc + (line.totalRefForaneoCents ?? 0n),
      0n
    );
    const fullBsForaneoCents = convertRefCentsToBsCents(
      totalForaneoCents,
      rateScaled
    );
    rawMethods = [
      {
        method: state.bsMethod,
        amount: centsToDecimalString(fullBsForaneoCents),
        reference: state.bsReference,
      },
    ];
  } else {
    rawMethods = state.mixedRows.map((row) => ({
      method: row.method,
      amount: row.amount,
      reference: row.reference,
    }));
  }

  const methodsCheck = validatePaymentMethods(rawMethods);
  if (!methodsCheck.ok) {
    return {
      isValid: false,
      error: methodsCheck.error,
      payload: null,
      resultingTerm: "CREDITO",
      remainingRefCents: totalRefCents,
      remainingDivisasCents: totalDivisasCents,
      canceledRefCents: 0n,
    };
  }

  const isForaneoPreset = state.preset === "BS_FORANEO_FULL";
  const calc = calculatePaymentAllocation({
    lines: payableLines,
    bcvRate: rateScaled,
    input: isForaneoPreset
      ? {
          mode: "BY_PRODUCTS",
          cashUsdLineIds: [],
          bsForaneoLineIds: payableLines.map((l) => l.id),
        }
      : {
          mode: "BY_AMOUNT",
          cashUsdCents: methodsCheck.cashUsdCents,
          bsCents: methodsCheck.bsCents,
        },
  });

  if (!calc.ok) {
    return {
      isValid: false,
      error: calc.error,
      payload: null,
      resultingTerm: "CREDITO",
      remainingRefCents: totalRefCents,
      remainingDivisasCents: totalDivisasCents,
      canceledRefCents: 0n,
    };
  }

  return {
    isValid: true,
    error: null,
    payload: isForaneoPreset
      ? {
          mode: "BY_PRODUCTS",
          methods: rawMethods,
          bsForaneoLineIndexes: lines.map((_, idx) => idx),
        }
      : {
          mode: "BY_AMOUNT",
          methods: rawMethods,
        },
    resultingTerm: calc.newNotePendingRefCents === 0n ? "CONTADO" : "CREDITO",
    remainingRefCents: calc.newNotePendingRefCents,
    remainingDivisasCents: calc.newNotePendingDivisasCents,
    canceledRefCents: calc.totalRefCanceledCents,
  };
}

export interface InitialPaymentSectionProps {
  stepTitle?: string;
  state: InitialPaymentState;
  evaluation: InitialPaymentEvaluation;
  totalDivisasCents: Cents;
  totalBsCents: Cents;
  totalBsForaneoCents?: Cents | null;
  disabled?: boolean;
}

// Bloque opcional de pago al emitir: contado ($ / Bs. / Foráneo) / abono parcial o crédito 10 días (7.6)
export function InitialPaymentSection({
  stepTitle = "4. Condición y pago al emitir",
  state,
  evaluation,
  totalDivisasCents,
  totalBsCents,
  totalBsForaneoCents = null,
  disabled = false,
}: InitialPaymentSectionProps) {
  const {
    preset,
    setPreset,
    bsMethod,
    setBsMethod,
    bsReference,
    setBsReference,
    mixedRows,
    setMixedRows,
  } = state;

  function addMixedRow() {
    setMixedRows((prev) => [
      ...prev,
      {
        id: `init-${Date.now()}-${prev.length + 1}`,
        method: prev.some((r) => r.method === "CASH_USD")
          ? "MOBILE_PAYMENT_BS"
          : "CASH_USD",
        amount: "",
        reference: "",
      },
    ]);
  }

  function updateMixedRow(id: string, patch: Partial<DraftMethodRow>) {
    setMixedRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );
  }

  function removeMixedRow(id: string) {
    setMixedRows((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  }

  return (
    <section className="space-y-3.5 border-t border-[var(--ps-border)] pt-5 sm:border-t-0 sm:ps-layer-1 sm:rounded-[var(--ps-radius-lg)] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Wallet className="h-4 w-4 text-[var(--ps-teal-700)]" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[var(--ps-text)]">
            {stepTitle}
          </h2>
        </div>
        <Badge variant={evaluation.resultingTerm === "CONTADO" ? "success" : "info"}>
          {evaluation.resultingTerm === "CONTADO" ? "Contado" : "Crédito · 10 días"}
        </Badge>
      </div>

      <div
        role="radiogroup"
        aria-label="Condición de pago al emitir"
        className="grid grid-cols-2 gap-2 sm:grid-cols-5"
      >
        {PRESET_OPTIONS.map((opt) => {
          const active = preset === opt.id;
          const foraneoUnavailable =
            opt.id === "BS_FORANEO_FULL" && totalBsForaneoCents === null;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled || foraneoUnavailable}
              onClick={() => setPreset(opt.id)}
              className={`cursor-pointer rounded-[var(--ps-radius-md)] border px-3 py-2.5 text-left transition ${
                active
                  ? opt.id === "BS_FORANEO_FULL"
                    ? "border-indigo-300 bg-indigo-50/80 shadow-xs ring-1 ring-indigo-300"
                    : "border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/70 shadow-xs ring-1 ring-[var(--ps-teal-border)]"
                  : "border-[var(--ps-border)] bg-white hover:bg-[var(--ps-surface-subtle)]"
              } disabled:cursor-not-allowed disabled:opacity-55`}
            >
              <span className="block text-xs font-bold text-[var(--ps-text)]">
                {opt.label}
              </span>
              <span className="block text-[11px] text-[var(--ps-text-secondary)]">
                {foraneoUnavailable ? "Sin precio completo" : opt.hint}
              </span>
            </button>
          );
        })}
      </div>

      {preset === "CREDIT_NONE" ? (
        <p className="rounded-[var(--ps-radius-md)] bg-[var(--ps-surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--ps-text-secondary)]">
          La nota se emitirá a <strong>crédito (plazo 10 días calendario)</strong> con todo el saldo pendiente por cobrar.
        </p>
      ) : null}

      {preset === "CASH_FULL" ? (
        <div className="flex items-center gap-2.5 rounded-[var(--ps-radius-md)] border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)]/55 px-3.5 py-2.5">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--ps-green-800)]" />
          <p className="text-xs font-medium text-[var(--ps-green-800)] tabular-nums">
            Se registrará pago total de contado por <strong>{formatUsd(totalDivisasCents)}</strong> en efectivo $. Saldo final: $0,00.
          </p>
        </div>
      ) : null}

      {preset === "BS_FULL" || preset === "BS_FORANEO_FULL" ? (
        <div
          className={`space-y-3 rounded-[var(--ps-radius-md)] border p-3.5 ${
            preset === "BS_FORANEO_FULL"
              ? "border-indigo-200 bg-indigo-50/45"
              : "border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/40"
          }`}
        >
          <p
            className={`text-xs font-medium tabular-nums ${
              preset === "BS_FORANEO_FULL"
                ? "text-indigo-800"
                : "text-[var(--ps-teal-800)]"
            }`}
          >
            {preset === "BS_FORANEO_FULL"
              ? "Pago de contado en bolívares (Foráneo): "
              : "Pago de contado en bolívares: "}
            <strong>
              {preset === "BS_FORANEO_FULL"
                ? totalBsForaneoCents !== null
                  ? formatBs(totalBsForaneoCents)
                  : "—"
                : formatBs(totalBsCents)}
            </strong>
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--ps-text)]">
                Medio en Bs.
              </span>
              <Select
                aria-label="Medio de pago en bolívares"
                value={bsMethod}
                onChange={(e) =>
                  setBsMethod(
                    e.target.value as "MOBILE_PAYMENT_BS" | "TRANSFER_BS"
                  )
                }
                options={[
                  { value: "MOBILE_PAYMENT_BS", label: "Pago Móvil (Bs.)" },
                  { value: "TRANSFER_BS", label: "Transferencia (Bs.)" },
                ]}
              />
            </label>
            <label className="block space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--ps-text)]">
                Referencia bancaria (4–30 caracteres)
              </span>
              <input
                type="text"
                maxLength={30}
                placeholder="Ej. 123456"
                value={bsReference}
                onChange={(e) => setBsReference(e.target.value)}
                className="h-10 w-full rounded-lg border border-[var(--ps-border)] bg-white px-3 text-sm font-medium uppercase tabular-nums text-[var(--ps-text)] focus:border-[var(--ps-teal-700)] focus:outline-none"
              />
            </label>
          </div>
        </div>
      ) : null}

      {preset === "MIXED_PARTIAL" ? (
        <div className="space-y-3 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--ps-text)]">
              Medios de pago iniciales
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled || mixedRows.length >= 6}
              onClick={addMixedRow}
              className="gap-1"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Agregar medio</span>
            </Button>
          </div>

          <div className="space-y-2.5">
            {mixedRows.map((row) => {
              const needsRef = row.method !== "CASH_USD";
              return (
                <div
                  key={row.id}
                  className="grid grid-cols-1 gap-2 rounded-[var(--ps-radius-sm)] border border-[var(--ps-border)] bg-white p-2.5 sm:grid-cols-12 sm:items-end"
                >
                  <div className={needsRef ? "sm:col-span-4" : "sm:col-span-6"}>
                    <span className="mb-1 block text-[11px] font-medium text-[var(--ps-text-secondary)]">
                      Medio
                    </span>
                    <Select
                      aria-label="Medio de pago"
                      value={row.method}
                      onChange={(e) => {
                        const nextMethod = e.target.value as PaymentMethodType;
                        updateMixedRow(row.id, {
                          method: nextMethod,
                          reference: nextMethod === "CASH_USD" ? "" : row.reference,
                        });
                      }}
                      options={METHOD_OPTIONS}
                    />
                  </div>
                  <div className={needsRef ? "sm:col-span-4" : "sm:col-span-5"}>
                    <label className="block">
                      <span className="mb-1 block text-[11px] font-medium text-[var(--ps-text-secondary)]">
                        {row.method === "CASH_USD" ? "Monto ($)" : "Monto (Bs.)"}
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder={row.method === "CASH_USD" ? "0,00" : "0,00"}
                        value={row.amount}
                        onChange={(e) =>
                          updateMixedRow(row.id, { amount: e.target.value })
                        }
                        className="h-10 w-full rounded-lg border border-[var(--ps-border)] bg-white px-3 text-sm font-semibold tabular-nums text-[var(--ps-text)] focus:border-[var(--ps-teal-700)] focus:outline-none"
                      />
                    </label>
                  </div>
                  {needsRef ? (
                    <div className="sm:col-span-3">
                      <label className="block">
                        <span className="mb-1 block text-[11px] font-medium text-[var(--ps-text-secondary)]">
                          Referencia
                        </span>
                        <input
                          type="text"
                          maxLength={30}
                          placeholder="4–30 car."
                          value={row.reference}
                          onChange={(e) =>
                            updateMixedRow(row.id, { reference: e.target.value })
                          }
                          className="h-10 w-full rounded-lg border border-[var(--ps-border)] bg-white px-3 text-sm font-medium uppercase tabular-nums text-[var(--ps-text)] focus:border-[var(--ps-teal-700)] focus:outline-none"
                        />
                      </label>
                    </div>
                  ) : null}
                  <div className="flex justify-end sm:col-span-1">
                    <button
                      type="button"
                      aria-label="Eliminar medio"
                      disabled={mixedRows.length <= 1}
                      onClick={() => removeMixedRow(row.id)}
                      className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-[var(--ps-border)] text-[var(--ps-text-secondary)] hover:bg-[var(--ps-danger-bg)] hover:text-[var(--ps-danger-text)] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {evaluation.error ? (
            <p className="text-xs font-medium text-[var(--ps-danger-text)]">
              {evaluation.error}
            </p>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--ps-radius-sm)] bg-white px-3 py-2 text-xs tabular-nums">
              <span className="text-[var(--ps-text-secondary)]">
                Abona: <strong className="text-[var(--ps-green-800)]">{formatUsd(evaluation.canceledRefCents)} ref.</strong>
              </span>
              {evaluation.remainingRefCents === 0n ? (
                <span className="font-bold text-[var(--ps-green-800)]">
                  Contado · Saldo final: $0,00
                </span>
              ) : (
                <span className="font-semibold text-[var(--ps-text)]">
                  Crédito (10 días) · Saldo: {formatUsd(evaluation.remainingDivisasCents)} efec. $ o{" "}
                  {formatUsd(evaluation.remainingRefCents)} ref.
                </span>
              )}
            </div>
          )}
        </div>
      ) : null}

      {preset === "BS_FULL" && evaluation.error ? (
        <p className="text-xs font-medium text-[var(--ps-danger-text)]">
          {evaluation.error}
        </p>
      ) : null}
    </section>
  );
}
