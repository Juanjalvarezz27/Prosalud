import {
  AlertTriangle,
  Clock,
  DollarSign,
  FileCheck2,
  Receipt,
  Wallet,
} from "lucide-react";
import { Badge, Card } from "@/src/components/ui";
import type {
  DashboardKpis,
  DashboardReceivablesSnapshot,
} from "@/src/lib/dashboard/queries";
import { formatNumberVe } from "@/src/lib/format";

interface DashboardKpisProps {
  kpis: DashboardKpis;
  receivables: DashboardReceivablesSnapshot;
}

export function DashboardKpisGrid({ kpis, receivables }: DashboardKpisProps) {
  return (
    <section
      aria-label="Indicadores principales"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
    >
      <Card layer={2} padding="md" className="flex flex-col justify-between gap-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ps-text-secondary)]">
              Facturado en notas
            </p>
            <p className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--ps-text)] ps-tabular">
              ${formatNumberVe(kpis.totalSoldRef)}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs ps-tabular">
              <span className="inline-flex items-center gap-1 rounded-md bg-[var(--ps-green-soft)] px-1.5 py-0.5 font-medium text-[var(--ps-green-700)] whitespace-nowrap">
                Divisas: ${formatNumberVe(kpis.totalSoldDivisas)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 font-medium text-sky-700 whitespace-nowrap">
                Ref.: ${formatNumberVe(kpis.totalSoldRef)}
              </span>
            </div>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ps-green-soft)] text-[var(--ps-green-700)]">
            <DollarSign className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="inline-flex items-center gap-1 text-xs text-[var(--ps-text-secondary)] ps-tabular">
            <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
            {kpis.validNotesCount} {kpis.validNotesCount === 1 ? "nota" : "notas"}
          </span>
        </div>
      </Card>

      <Card layer={2} padding="md" className="flex flex-col justify-between gap-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ps-text-secondary)]">
              Cobrado (real)
            </p>
            <p className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--ps-text)] ps-tabular">
              ${formatNumberVe(kpis.totalCollectedRef)}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs ps-tabular">
              <span className="inline-flex items-center gap-1 rounded-md bg-[var(--ps-green-soft)] px-1.5 py-0.5 font-medium text-[var(--ps-green-700)] whitespace-nowrap">
                Divisas: ${formatNumberVe(kpis.totalCollectedDivisas)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 font-medium text-sky-700 whitespace-nowrap">
                Ref.: ${formatNumberVe(kpis.totalCollectedRefBs)}
              </span>
            </div>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
            <Wallet className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="inline-flex items-center gap-1 text-xs text-[var(--ps-text-secondary)] ps-tabular">
            <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
            {kpis.convertedQuotesCount}{" "}
            {kpis.convertedQuotesCount === 1 ? "cot. convertida" : "cot. convertidas"}
          </span>
        </div>
      </Card>

      <Card layer={2} padding="md" className="flex flex-col justify-between gap-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ps-text-secondary)]">
              Por cobrar (ref.)
            </p>
            <p className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--ps-text)] ps-tabular">
              ${formatNumberVe(receivables.totalReceivableRef)}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs ps-tabular">
              <span className="inline-flex items-center gap-1 rounded-md bg-[var(--ps-green-soft)] px-1.5 py-0.5 font-medium text-[var(--ps-green-700)] whitespace-nowrap">
                Divisas: ${formatNumberVe(receivables.totalReceivableDivisas)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 font-medium text-sky-700 whitespace-nowrap">
                Ref.: ${formatNumberVe(receivables.totalReceivableRef)}
              </span>
            </div>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
            <Clock className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 text-xs text-[var(--ps-text-secondary)]">
          <span className="ps-tabular">
            {receivables.openCount}{" "}
            {receivables.openCount === 1 ? "nota abierta" : "notas abiertas"}
          </span>
        </div>
      </Card>

      <Card layer={2} padding="md" className="flex flex-col justify-between gap-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ps-text-secondary)]">
              Vencido (ref.)
            </p>
            <p
              className={`mt-1.5 text-2xl font-bold tracking-tight ps-tabular ${
                receivables.totalOverdueRef > 0
                  ? "text-rose-700"
                  : "text-[var(--ps-text)]"
              }`}
            >
              ${formatNumberVe(receivables.totalOverdueRef)}
            </p>
            <p className="mt-0.5 text-xs text-[var(--ps-text-secondary)] ps-tabular">
              Divisas:{" "}
              <strong className="font-semibold text-[var(--ps-text)]">
                ${formatNumberVe(receivables.totalOverdueDivisas)}
              </strong>
            </p>
          </div>
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              receivables.totalOverdueRef > 0
                ? "bg-rose-50 text-rose-700"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ps-text-secondary)]">
          <span className="ps-tabular">
            Próx. 3 días:{" "}
            <strong className="font-semibold text-[var(--ps-text)]">
              ${formatNumberVe(receivables.totalDueSoonRef)}
            </strong>
          </span>
          <Badge
            variant={receivables.overdueCount > 0 ? "danger" : "success"}
            hideDefaultIcon
            className="ps-tabular"
          >
            {receivables.overdueCount}{" "}
            {receivables.overdueCount === 1 ? "vencida" : "vencidas"}
          </Badge>
        </div>
      </Card>
    </section>
  );
}
