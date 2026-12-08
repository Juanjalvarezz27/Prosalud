import Link from "next/link";
import { Award, Package, UserCheck, Users } from "lucide-react";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/src/components/ui";
import type {
  ClientRankingItem,
  ProductRankingItem,
  WorkerRankingItem,
} from "@/src/lib/dashboard/queries";
import { formatNumberVe } from "@/src/lib/format";

interface RankingsSectionProps {
  topProducts: ProductRankingItem[];
  topClients: ClientRankingItem[];
  salesByWorker: WorkerRankingItem[];
}

export function RankingsSection({
  topProducts,
  topClients,
  salesByWorker,
}: RankingsSectionProps) {
  return (
    <section
      aria-label="Rankings del período"
      className="grid grid-cols-1 gap-4 lg:grid-cols-3"
    >
      <Card layer={1} padding="lg">
        <CardHeader className="flex flex-row items-start justify-between gap-2">
          <div>
            <CardTitle>Productos más vendidos</CardTitle>
            <CardDescription>Por unidades en notas válidas</CardDescription>
          </div>
          <Package
            className="h-4 w-4 shrink-0 text-[var(--ps-green-700)]"
            aria-hidden="true"
          />
        </CardHeader>

        {topProducts.length === 0 ? (
          <p className="mt-4 rounded-xl bg-[var(--ps-surface-subtle)] p-4 text-center text-xs text-[var(--ps-text-secondary)]">
            Sin ventas de productos en este período.
          </p>
        ) : (
          <ol className="mt-4 space-y-2">
            {topProducts.map((item, idx) => (
              <li
                key={item.key}
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--ps-border)] bg-white/80 px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ps-surface-subtle)] text-xs font-semibold text-[var(--ps-text-secondary)] ps-tabular">
                    {idx + 1}
                  </span>
                  <span className="truncate text-sm font-medium text-[var(--ps-text)]">
                    {item.description}
                  </span>
                </div>
                <div className="shrink-0 text-right ps-tabular">
                  <p className="text-xs font-bold text-[var(--ps-text)]">
                    {item.unitsSold} {item.unitsSold === 1 ? "ud." : "uds."}
                  </p>
                  <p className="text-[11px] text-[var(--ps-text-secondary)]">
                    ${formatNumberVe(item.totalRef)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Card>

      <Card layer={1} padding="lg">
        <CardHeader className="flex flex-row items-start justify-between gap-2">
          <div>
            <CardTitle>Clientes que más compran</CardTitle>
            <CardDescription>Total comprado ($ ref.)</CardDescription>
          </div>
          <Users
            className="h-4 w-4 shrink-0 text-[var(--ps-green-700)]"
            aria-hidden="true"
          />
        </CardHeader>

        {topClients.length === 0 ? (
          <p className="mt-4 rounded-xl bg-[var(--ps-surface-subtle)] p-4 text-center text-xs text-[var(--ps-text-secondary)]">
            Sin compras de clientes en este período.
          </p>
        ) : (
          <ol className="mt-4 space-y-2">
            {topClients.map((item, idx) => (
              <li
                key={item.key}
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--ps-border)] bg-white/80 px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ps-surface-subtle)] text-xs font-semibold text-[var(--ps-text-secondary)] ps-tabular">
                    {idx + 1}
                  </span>
                  {item.clientId ? (
                    <Link
                      href={`/clientes?clientId=${encodeURIComponent(item.clientId)}`}
                      className="truncate text-sm font-medium text-[var(--ps-text)] hover:text-[var(--ps-green-700)] hover:underline"
                    >
                      {item.clientName}
                    </Link>
                  ) : (
                    <span className="truncate text-sm font-medium text-[var(--ps-text)]">
                      {item.clientName}
                    </span>
                  )}
                </div>
                <div className="shrink-0 text-right ps-tabular">
                  <p className="text-xs font-bold text-[var(--ps-text)]">
                    ${formatNumberVe(item.totalRef)}
                  </p>
                  <p className="text-[11px] text-[var(--ps-text-secondary)]">
                    {item.notesCount}{" "}
                    {item.notesCount === 1 ? "nota" : "notas"}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Card>

      <Card layer={1} padding="lg">
        <CardHeader className="flex flex-row items-start justify-between gap-2">
          <div>
            <CardTitle>Ventas por trabajador</CardTitle>
            <CardDescription>Notas válidas emitidas ($ ref.)</CardDescription>
          </div>
          <UserCheck
            className="h-4 w-4 shrink-0 text-[var(--ps-green-700)]"
            aria-hidden="true"
          />
        </CardHeader>

        {salesByWorker.length === 0 ? (
          <p className="mt-4 rounded-xl bg-[var(--ps-surface-subtle)] p-4 text-center text-xs text-[var(--ps-text-secondary)]">
            Sin ventas registradas en este período.
          </p>
        ) : (
          <ol className="mt-4 space-y-2">
            {salesByWorker.map((item, idx) => (
              <li
                key={item.key}
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--ps-border)] bg-white/80 px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ps-surface-subtle)] text-xs font-semibold text-[var(--ps-text-secondary)] ps-tabular">
                    {idx === 0 ? (
                      <Award className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                    ) : (
                      idx + 1
                    )}
                  </span>
                  <span className="truncate text-sm font-medium text-[var(--ps-text)]">
                    {item.workerName}
                  </span>
                </div>
                <div className="shrink-0 text-right ps-tabular">
                  <p className="text-xs font-bold text-[var(--ps-text)]">
                    ${formatNumberVe(item.totalRef)}
                  </p>
                  <p className="text-[11px] text-[var(--ps-text-secondary)]">
                    {item.notesCount}{" "}
                    {item.notesCount === 1 ? "nota" : "notas"}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </section>
  );
}
