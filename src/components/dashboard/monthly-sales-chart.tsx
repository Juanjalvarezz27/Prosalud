"use client";

import * as React from "react";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/src/components/ui";
import type { MonthlySalesPoint } from "@/src/lib/dashboard/queries";
import { formatNumberVe } from "@/src/lib/format";

interface MonthlySalesChartProps {
  data: MonthlySalesPoint[];
}

export function MonthlySalesChart({ data }: MonthlySalesChartProps) {
  const [hoveredIdx, setHoveredIdx] = React.useState<number | null>(null);

  const maxVal = Math.max(1, ...data.map((d) => d.collectedRef));
  const totalCollectedWindow = data.reduce(
    (sum, item) => sum + item.collectedRef,
    0
  );
  const totalDivisas = data.reduce((sum, item) => sum + item.divisasUsd, 0);
  const totalRefBsUsd = data.reduce((sum, item) => sum + item.refBsUsd, 0);
  const totalBsAmount = data.reduce((sum, item) => sum + item.bsAmount, 0);

  const activePoint = hoveredIdx !== null ? data[hoveredIdx] ?? null : null;
  const activeBarPct = activePoint
    ? Math.min(100, Math.round((activePoint.collectedRef / maxVal) * 100))
    : 0;
  const showOnRight = hoveredIdx !== null && hoveredIdx < data.length / 2;

  return (
    <Card layer={1} padding="lg" className="flex h-full min-w-0 flex-col">
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle>Evolución diaria de cobros</CardTitle>
          <CardDescription>
            Dinero cobrado en Divisas ($) vs. Ref. (Bs.) · {data.length} días
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-[var(--ps-text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-sm bg-[var(--ps-green-700)]"
              aria-hidden="true"
            />
            Divisas ($)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-sm bg-sky-500"
              aria-hidden="true"
            />
            Ref. (Bs.)
          </span>
        </div>
      </CardHeader>

      {totalCollectedWindow === 0 ? (
        <div className="mt-6 flex min-h-52 flex-1 items-center justify-center rounded-2xl border border-dashed border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-6 text-center text-sm text-[var(--ps-text-secondary)]">
          Sin cobros registrados en este mes.
        </div>
      ) : (
        <div className="mt-5 flex flex-1 flex-col justify-end gap-4">
          <div className="relative min-w-0">
            {activePoint && hoveredIdx !== null && (
              <div
                role="status"
                aria-live="polite"
                className="pointer-events-none absolute z-20 hidden w-60 rounded-2xl border border-white/10 bg-slate-900/95 p-3 text-xs text-white shadow-xl backdrop-blur-md sm:block"
                style={{
                  bottom: `clamp(28px, calc(${Math.round(activeBarPct * 0.65)}% + 24px), 120px)`,
                  left: showOnRight
                    ? `calc(${((hoveredIdx + 1) / data.length) * 100}% + 10px)`
                    : `calc(${(hoveredIdx / data.length) * 100}% - 15rem - 10px)`,
                }}
              >
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                  <span className="font-semibold text-white">
                    {activePoint.label}
                  </span>
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-slate-200 ps-tabular">
                    {activePoint.notesCount}{" "}
                    {activePoint.notesCount === 1 ? "cobro" : "cobros"}
                  </span>
                </div>

                <div className="mt-2 space-y-1.5 ps-tabular">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-slate-300">
                      <span className="h-2 w-2 rounded-full bg-emerald-400" />
                      Divisas ($)
                    </span>
                    <span className="font-semibold text-white">
                      ${formatNumberVe(activePoint.divisasUsd)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-slate-300">
                      <span className="h-2 w-2 rounded-full bg-sky-400" />
                      Ref. (Bs.)
                    </span>
                    <span className="font-semibold text-white">
                      ${formatNumberVe(activePoint.refBsUsd)}
                      {activePoint.bsAmount > 0 && (
                        <span className="ml-1 text-[10px] font-normal text-slate-400">
                          ({formatNumberVe(activePoint.bsAmount, 0)} Bs.)
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-1.5 font-semibold text-white">
                    <span className="text-slate-300">Total cobrado</span>
                    <span>${formatNumberVe(activePoint.collectedRef)}</span>
                  </div>
                </div>
              </div>
            )}

            <div className="overflow-x-auto pb-1">
              <div
                role="img"
                aria-label="Gráfico de barras diario de cobros en Divisas y Ref."
                onMouseLeave={() => setHoveredIdx(null)}
                className="grid min-w-[640px] items-end gap-1 sm:gap-1.5"
                style={{
                  gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))`,
                }}
              >
                {data.map((point, idx) => {
                  const divisasPct =
                    point.divisasUsd > 0
                      ? Math.max(4, Math.round((point.divisasUsd / maxVal) * 100))
                      : 0;
                  const refPct =
                    point.refBsUsd > 0
                      ? Math.max(4, Math.round((point.refBsUsd / maxVal) * 100))
                      : 0;

                  const sumPct = divisasPct + refPct;
                  const scale = sumPct > 100 ? 100 / sumPct : 1;
                  const isActive = hoveredIdx === idx;
                  const isDimmed = hoveredIdx !== null && !isActive;

                  return (
                    <button
                      key={point.monthKey}
                      type="button"
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onFocus={() => setHoveredIdx(idx)}
                      onBlur={() =>
                        setHoveredIdx((prev) => (prev === idx ? null : prev))
                      }
                      onClick={() =>
                        setHoveredIdx((prev) => (prev === idx ? null : idx))
                      }
                      aria-label={`${point.label}: Divisas $${formatNumberVe(point.divisasUsd)}, Ref $${formatNumberVe(point.refBsUsd)}`}
                      className={`group flex flex-col items-center gap-2 rounded-xl py-1 text-left transition-opacity duration-100 focus:outline-none ${
                        isDimmed ? "opacity-60" : "opacity-100"
                      }`}
                    >
                      <div className="h-4 text-[10px] font-medium text-[var(--ps-text-secondary)] ps-tabular">
                        {point.collectedRef > 0
                          ? `$${formatNumberVe(point.collectedRef, 0)}`
                          : ""}
                      </div>
                      <div
                        className={`flex h-56 w-full flex-col-reverse items-center justify-start gap-0.5 rounded-lg px-1 pb-1 pt-2 transition-all duration-150 sm:h-64 ${
                          isActive
                            ? "bg-white shadow-sm ring-1 ring-[var(--ps-border)]"
                            : "bg-[var(--ps-surface-subtle)]"
                        }`}
                      >
                        {divisasPct > 0 && (
                          <div
                            className="w-full max-w-5 rounded-sm bg-[var(--ps-green-700)] transition-all duration-300 group-hover:brightness-110"
                            style={{ height: `${divisasPct * scale}%` }}
                          />
                        )}
                        {refPct > 0 && (
                          <div
                            className="w-full max-w-5 rounded-sm bg-sky-500 transition-all duration-300 group-hover:brightness-110"
                            style={{ height: `${refPct * scale}%` }}
                          />
                        )}
                      </div>
                      <div className="text-center">
                        <span
                          className={`block text-[11px] font-medium ps-tabular transition-colors ${
                            isActive
                              ? "font-semibold text-[var(--ps-text)]"
                              : "text-[var(--ps-text-secondary)]"
                          }`}
                        >
                          {point.shortLabel}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {activePoint && (
            <div className="rounded-xl border border-slate-200 bg-slate-900 px-3.5 py-2.5 text-xs text-white shadow-sm sm:hidden">
              <div className="flex items-center justify-between gap-2 font-semibold">
                <span>{activePoint.label}</span>
                <span className="ps-tabular">
                  Total: ${formatNumberVe(activePoint.collectedRef)}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 ps-tabular">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  Divisas: ${formatNumberVe(activePoint.divisasUsd)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-sky-400" />
                  Ref.: ${formatNumberVe(activePoint.refBsUsd)} (
                  {formatNumberVe(activePoint.bsAmount, 0)} Bs.)
                </span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 border-t border-[var(--ps-border)] pt-3 text-xs sm:grid-cols-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--ps-surface-subtle)] px-3.5 py-2.5">
              <span className="inline-flex items-center gap-2 font-medium text-[var(--ps-text-secondary)]">
                <span className="h-2.5 w-2.5 rounded-full bg-[var(--ps-green-700)]" />
                Total Divisas ($)
              </span>
              <span className="font-semibold text-[var(--ps-text)] ps-tabular">
                ${formatNumberVe(totalDivisas)}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--ps-surface-subtle)] px-3.5 py-2.5">
              <span className="inline-flex items-center gap-2 font-medium text-[var(--ps-text-secondary)]">
                <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
                Total Ref. (Bs.)
              </span>
              <span className="font-semibold text-[var(--ps-text)] ps-tabular">
                ${formatNumberVe(totalRefBsUsd)}{" "}
                <span className="font-normal text-[var(--ps-text-secondary)]">
                  ({formatNumberVe(totalBsAmount, 0)} Bs.)
                </span>
              </span>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
