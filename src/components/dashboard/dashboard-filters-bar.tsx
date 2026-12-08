"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Calendar } from "lucide-react";
import { Badge, Button, Card } from "@/src/components/ui";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import type {
  DashboardDatePreset,
  DashboardFilters,
} from "@/src/lib/dashboard/queries";

interface DashboardFiltersBarProps {
  filters: DashboardFilters;
  bcvIndicator: BcvIndicatorData;
}

const PRESETS: Array<{ value: Exclude<DashboardDatePreset, "custom">; label: string }> = [
  { value: "this_month", label: "Este mes" },
  { value: "last_month", label: "Mes anterior" },
  { value: "last_6_months", label: "Últimos 6 meses" },
];

export function DashboardFiltersBar({
  filters,
  bcvIndicator,
}: DashboardFiltersBarProps) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [from, setFrom] = React.useState(filters.from);
  const [to, setTo] = React.useState(filters.to);

  function applyPreset(preset: Exclude<DashboardDatePreset, "custom">) {
    startTransition(() => {
      const params = new URLSearchParams();
      if (preset !== "this_month") {
        params.set("preset", preset);
      }
      const query = params.toString();
      router.push(query ? `/?${query}` : "/");
    });
  }

  function applyCustomRange(e: React.FormEvent) {
    e.preventDefault();
    if (!from || !to) return;
    startTransition(() => {
      const params = new URLSearchParams();
      params.set("from", from);
      params.set("to", to);
      router.push(`/?${params.toString()}`);
    });
  }

  return (
    <Card
      layer={2}
      padding="md"
      className={`flex flex-col gap-4 transition-opacity ${
        isPending ? "opacity-75" : ""
      }`}
    >
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <Calendar
              className="h-4 w-4 text-[var(--ps-green-700)]"
              aria-hidden="true"
            />
            <span className="text-sm font-semibold text-[var(--ps-text)]">
              Resumen · {filters.periodLabel}
            </span>
          </div>
          <Badge
            variant={
              !bcvIndicator.hasRate
                ? "danger"
                : bcvIndicator.isOutdated
                  ? "warning"
                  : "success"
            }
            className="ps-tabular"
          >
            BCV: {bcvIndicator.formattedValue}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/cotizaciones/nueva"
            className="ps-pressable inline-flex min-h-9 items-center justify-center rounded-full border border-[var(--ps-border)] bg-white px-3.5 text-xs font-semibold text-[var(--ps-text)] shadow-xs hover:bg-[var(--ps-surface-subtle)]"
          >
            Nueva cotización
          </Link>
          <Link
            href="/notas?new=1"
            className="ps-pressable inline-flex min-h-9 items-center justify-center rounded-full border border-[var(--ps-border)] bg-white px-3.5 text-xs font-semibold text-[var(--ps-text)] shadow-xs hover:bg-[var(--ps-surface-subtle)]"
          >
            Nueva nota directa
          </Link>
          <Link
            href="/cobranza"
            className="ps-pressable inline-flex min-h-9 items-center justify-center rounded-full border border-[var(--ps-border)] bg-white px-3.5 text-xs font-semibold text-[var(--ps-text)] shadow-xs hover:bg-[var(--ps-surface-subtle)]"
          >
            Ir a cobranza
          </Link>
          <Link
            href="/productos"
            className="ps-pressable inline-flex min-h-9 items-center justify-center rounded-full border border-[var(--ps-border)] bg-white px-3.5 text-xs font-semibold text-[var(--ps-text)] shadow-xs hover:bg-[var(--ps-surface-subtle)]"
          >
            Productos
          </Link>
        </div>
      </div>

      <div className="flex flex-col gap-3 border-t border-[var(--ps-border)] pt-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Períodos rápidos">
          {PRESETS.map((item) => {
            const active = filters.preset === item.value;
            return (
              <button
                key={item.value}
                type="button"
                disabled={isPending}
                onClick={() => applyPreset(item.value)}
                className={`ps-pressable min-h-8 cursor-pointer rounded-full px-3 text-xs font-medium transition-colors disabled:cursor-not-allowed ${
                  active
                    ? "bg-[var(--ps-green-700)] text-white shadow-xs"
                    : "border border-[var(--ps-border)] bg-white text-[var(--ps-text-secondary)] hover:text-[var(--ps-text)]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <form
          onSubmit={applyCustomRange}
          className="flex flex-wrap items-center gap-2"
        >
          <label className="flex items-center gap-1.5 text-xs text-[var(--ps-text-secondary)]">
            <span>Desde</span>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="min-h-8 rounded-xl border border-[var(--ps-border)] bg-white px-2.5 text-xs text-[var(--ps-text)] ps-tabular focus:border-[var(--ps-green-700)] focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-[var(--ps-text-secondary)]">
            <span>Hasta</span>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="min-h-8 rounded-xl border border-[var(--ps-border)] bg-white px-2.5 text-xs text-[var(--ps-text)] ps-tabular focus:border-[var(--ps-green-700)] focus:outline-none"
            />
          </label>
          <Button
            type="submit"
            variant="secondary"
            size="sm"
            disabled={isPending || !from || !to}
          >
            Aplicar
          </Button>
        </form>
      </div>
    </Card>
  );
}
