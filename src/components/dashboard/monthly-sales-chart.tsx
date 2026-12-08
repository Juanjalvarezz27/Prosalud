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
  const maxVal = Math.max(
    1,
    ...data.map((d) => Math.max(d.soldRef, d.collectedRef))
  );
  const totalSoldWindow = data.reduce((sum, item) => sum + item.soldRef, 0);

  return (
    <Card layer={1} padding="lg" className="flex h-full flex-col justify-between">
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle>Evolución mensual de ventas</CardTitle>
          <CardDescription>
            Comparativo de vendido vs. cobrado ($ ref.) en los últimos{" "}
            {data.length} meses
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--ps-text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-sm bg-[var(--ps-green-700)]"
              aria-hidden="true"
            />
            Vendido
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-sm bg-sky-500"
              aria-hidden="true"
            />
            Cobrado
          </span>
        </div>
      </CardHeader>

      {totalSoldWindow === 0 &&
      data.every((item) => item.collectedRef === 0) ? (
        <div className="mt-6 flex min-h-48 items-center justify-center rounded-2xl border border-dashed border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-6 text-center text-sm text-[var(--ps-text-secondary)]">
          Sin ventas ni cobros registrados en este período.
        </div>
      ) : (
        <div className="mt-5">
          <div
            role="img"
            aria-label="Gráfico de barras de ventas y cobros mensuales"
            className="grid items-end gap-2 sm:gap-3"
            style={{
              gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))`,
            }}
          >
            {data.map((point) => {
              const soldPct = Math.max(
                point.soldRef > 0 ? 6 : 0,
                Math.round((point.soldRef / maxVal) * 100)
              );
              const collectedPct = Math.max(
                point.collectedRef > 0 ? 6 : 0,
                Math.round((point.collectedRef / maxVal) * 100)
              );

              return (
                <div
                  key={point.monthKey}
                  className="group flex flex-col items-center gap-2"
                >
                  <div className="hidden text-[11px] font-medium text-[var(--ps-text-secondary)] ps-tabular sm:block">
                    ${formatNumberVe(point.soldRef, 0)}
                  </div>
                  <div
                    className="flex h-44 w-full items-end justify-center gap-1 rounded-xl bg-[var(--ps-surface-subtle)] px-1.5 pb-1.5 pt-3"
                    title={`${point.label} · Vendido: $${formatNumberVe(point.soldRef)} · Cobrado: $${formatNumberVe(point.collectedRef)} (${point.notesCount} notas)`}
                  >
                    <div
                      className="w-full max-w-5 rounded-t-md bg-[var(--ps-green-700)] transition-all duration-300"
                      style={{ height: `${soldPct}%` }}
                    />
                    <div
                      className="w-full max-w-5 rounded-t-md bg-sky-500 transition-all duration-300"
                      style={{ height: `${collectedPct}%` }}
                    />
                  </div>
                  <div className="text-center">
                    <span className="block text-xs font-medium text-[var(--ps-text)]">
                      {point.shortLabel}
                    </span>
                    <span className="block text-[10px] text-[var(--ps-text-secondary)] ps-tabular sm:hidden">
                      ${formatNumberVe(point.soldRef, 0)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Card>
  );
}
