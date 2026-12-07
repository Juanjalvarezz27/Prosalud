"use client";

import * as React from "react";
import { cn } from "@/src/lib/cn";
import { formatBs, formatNumberVe } from "@/src/lib/format";
import {
  convertRefCentsToBsCents,
  parseCents,
  parseRate,
  type Cents,
} from "@/src/lib/money";

export interface DualBalanceProps {
  divisas: number;
  refAmount: number;
  bcvRate?: number | string | null;
  compact?: boolean;
  className?: string;
  divisasLabel?: string;
  refLabel?: string;
  hint?: string;
}

export function computeBsCents(
  refAmount: number,
  bcvRate?: number | string | null
): Cents | null {
  if (bcvRate === null || bcvRate === undefined || bcvRate === "") return null;
  try {
    const rateScaled = parseRate(String(bcvRate));
    if (rateScaled <= 0n) return null;
    const refCents = parseCents(refAmount.toFixed(2));
    return convertRefCentsToBsCents(refCents, rateScaled);
  } catch {
    return null;
  }
}

// Muestra ambas opciones de cobro en una sola barra dividida ("En efectivo $" | "o en Bs.") sin cajas anidadas ni confusión
export function DualBalanceChoice({
  divisas,
  refAmount,
  bcvRate,
  compact = false,
  className,
  divisasLabel = "En efectivo $",
  refLabel,
  hint,
}: DualBalanceProps) {
  const bsCents = React.useMemo(
    () => computeBsCents(refAmount, bcvRate),
    [refAmount, bcvRate]
  );

  const effectiveRefLabel =
    refLabel ?? (bsCents !== null ? "o en Bs. ($ ref.)" : "o Referencial ($)");

  return (
    <div className={cn("space-y-1.5 tabular-nums", className)}>
      {hint ? (
        <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
          {hint}
        </p>
      ) : null}

      <div
        className={cn(
          "grid divide-x divide-[var(--ps-border)] rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)]",
          bsCents !== null ? "grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]" : "grid-cols-2"
        )}
      >
        <div
          className={cn(
            "flex min-w-0 flex-col justify-center",
            compact ? "px-2.5 py-2" : "px-3.5 py-3"
          )}
        >
          <p className="truncate text-[11px] font-medium text-[var(--ps-text-secondary)]">
            {divisasLabel}
          </p>
          <p
            className={cn(
              "mt-0.5 font-bold leading-tight text-[var(--ps-green-800)]",
              compact ? "text-sm sm:text-[15px]" : "text-lg"
            )}
          >
            ${formatNumberVe(divisas)}
          </p>
        </div>

        <div
          className={cn(
            "flex min-w-0 flex-col justify-center",
            compact ? "px-2.5 py-2" : "px-3.5 py-3"
          )}
        >
          <p className="truncate text-[11px] font-medium text-[var(--ps-text-secondary)]">
            {effectiveRefLabel}
          </p>
          {bsCents !== null ? (
            <>
              <p
                className={cn(
                  "mt-0.5 font-bold leading-tight text-[var(--ps-teal-800)]",
                  compact ? "text-[13px] sm:text-sm" : "text-base sm:text-lg"
                )}
              >
                {formatBs(bsCents)}
              </p>
              <p className="mt-0.5 text-[11px] font-medium text-[var(--ps-text-secondary)]">
                ${formatNumberVe(refAmount)} ref.
              </p>
            </>
          ) : (
            <p
              className={cn(
                "mt-0.5 font-bold leading-tight text-[var(--ps-teal-800)]",
                compact ? "text-base" : "text-lg"
              )}
            >
              ${formatNumberVe(refAmount)} ref.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

// Bloque limpio de dos líneas para tarjetas KPI ("$X en efectivo $" / "o X Bs. ($Y ref.)")
export function DualBalanceKpi({
  divisas,
  refAmount,
  bcvRate,
  tone = "default",
}: {
  divisas: number;
  refAmount: number;
  bcvRate?: number | string | null;
  tone?: "default" | "danger";
}) {
  const bsCents = React.useMemo(
    () => computeBsCents(refAmount, bcvRate),
    [refAmount, bcvRate]
  );

  return (
    <div className="mt-2 space-y-1 tabular-nums">
      <p className="flex flex-wrap items-baseline gap-x-1.5">
        <span
          className={cn(
            "text-2xl font-bold leading-tight",
            tone === "danger"
              ? "text-[var(--ps-danger-text)]"
              : "text-[var(--ps-green-800)]"
          )}
        >
          ${formatNumberVe(divisas)}
        </span>
        <span className="text-xs font-medium text-[var(--ps-text-secondary)]">
          en efectivo $
        </span>
      </p>
      <p className="text-xs font-semibold text-[var(--ps-teal-700)]">
        <span className="font-normal text-[var(--ps-text-secondary)]">o </span>
        {bsCents !== null ? (
          <>
            {formatBs(bsCents)}{" "}
            <span className="font-normal text-[var(--ps-text-secondary)]">
              (${formatNumberVe(refAmount)} ref.)
            </span>
          </>
        ) : (
          <span>${formatNumberVe(refAmount)} ref.</span>
        )}
      </p>
    </div>
  );
}

// Versión compacta en línea para subtítulos y filas de historial
export function DualBalanceInline({
  divisas,
  refAmount,
  bcvRate,
  className,
}: {
  divisas: number;
  refAmount: number;
  bcvRate?: number | string | null;
  className?: string;
}) {
  const bsCents = React.useMemo(
    () => computeBsCents(refAmount, bcvRate),
    [refAmount, bcvRate]
  );

  return (
    <span className={cn("inline-flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 tabular-nums", className)}>
      <span className="font-semibold text-[var(--ps-green-800)]">
        ${formatNumberVe(divisas)} efec. $
      </span>
      <span className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
        o
      </span>
      <span className="font-semibold text-[var(--ps-teal-700)]">
        {bsCents !== null
          ? `${formatBs(bsCents)} ($${formatNumberVe(refAmount)} ref.)`
          : `$${formatNumberVe(refAmount)} ref.`}
      </span>
    </span>
  );
}
