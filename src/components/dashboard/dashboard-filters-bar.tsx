"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Calendar } from "lucide-react";
import { Badge, Button, Card, Select } from "@/src/components/ui";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import type { DashboardFilters } from "@/src/lib/dashboard/queries";

interface DashboardFiltersBarProps {
  filters: DashboardFilters;
  bcvIndicator: BcvIndicatorData;
}

const MONTH_OPTIONS = [
  { value: "1", label: "Enero" },
  { value: "2", label: "Febrero" },
  { value: "3", label: "Marzo" },
  { value: "4", label: "Abril" },
  { value: "5", label: "Mayo" },
  { value: "6", label: "Junio" },
  { value: "7", label: "Julio" },
  { value: "8", label: "Agosto" },
  { value: "9", label: "Septiembre" },
  { value: "10", label: "Octubre" },
  { value: "11", label: "Noviembre" },
  { value: "12", label: "Diciembre" },
];

const MAX_DASHBOARD_YEAR = Math.max(2028, new Date().getFullYear() + 1);
const YEAR_OPTIONS = Array.from(
  { length: MAX_DASHBOARD_YEAR - 2026 + 1 },
  (_, idx) => {
    const year = String(2026 + idx);
    return { value: year, label: year };
  }
);

function parseYearMonth(fromIso: string): { year: string; month: string } {
  const [y, m] = fromIso.split("-").map(Number);
  const clampedYear =
    Number.isFinite(y) && y >= 2026 && y <= MAX_DASHBOARD_YEAR ? y : 2026;
  const clampedMonth = Number.isFinite(m) && m >= 1 && m <= 12 ? m : 1;
  return {
    year: String(clampedYear),
    month: String(clampedMonth),
  };
}

export function DashboardFiltersBar({
  filters,
  bcvIndicator,
}: DashboardFiltersBarProps) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const initial = parseYearMonth(filters.from);
  const [year, setYear] = React.useState(initial.year);
  const [month, setMonth] = React.useState(initial.month);

  function applyMonthYear(e: React.FormEvent) {
    e.preventDefault();
    startTransition(() => {
      const params = new URLSearchParams();
      params.set("year", year);
      params.set("month", month);
      router.push(`/estadisticas?${params.toString()}`);
    });
  }

  return (
    <Card
      layer={2}
      padding="md"
      className={`flex flex-col gap-3 transition-opacity lg:flex-row lg:items-center lg:justify-between ${
        isPending ? "opacity-75" : ""
      }`}
    >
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
          hideDefaultIcon
          className="ps-tabular"
        >
          BCV: {bcvIndicator.formattedValue}
        </Badge>
      </div>

      <form
        onSubmit={applyMonthYear}
        className="flex w-full items-center gap-2 lg:w-auto"
      >
        <div className="min-w-0 flex-1 sm:w-36 sm:flex-none">
          <Select
            aria-label="Mes"
            options={MONTH_OPTIONS}
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="min-h-10 rounded-full py-2 text-xs font-medium"
          />
        </div>

        <div className="w-24 shrink-0 sm:w-28">
          <Select
            aria-label="Año"
            options={YEAR_OPTIONS}
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="min-h-10 rounded-full py-2 text-xs font-medium ps-tabular"
          />
        </div>

        <Button
          type="submit"
          variant="secondary"
          size="sm"
          disabled={isPending}
          className="shrink-0"
        >
          Aplicar
        </Button>
      </form>
    </Card>
  );
}
