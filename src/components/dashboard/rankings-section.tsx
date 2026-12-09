import Link from "next/link";
import { Package, Users } from "lucide-react";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/src/components/ui";
import type {
  ClientRankingItem,
  ProductRankingItem,
} from "@/src/lib/dashboard/queries";
import { formatNumberVe } from "@/src/lib/format";

interface RankingsSectionProps {
  topProducts: ProductRankingItem[];
  topClients: ClientRankingItem[];
}

export function RankingsSection({
  topProducts,
  topClients,
}: RankingsSectionProps) {
  return (
    <section
      aria-label="Rankings del período"
      className="grid grid-cols-1 gap-4 lg:grid-cols-2"
    >
      <Card layer={1} padding="lg" className="min-w-0">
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
                </div>
              </li>
            ))}
          </ol>
        )}
      </Card>

      <Card layer={1} padding="lg" className="min-w-0">
        <CardHeader className="flex flex-row items-start justify-between gap-2">
          <div>
            <CardTitle>Clientes que más compran</CardTitle>
            <CardDescription>
              Notas pagadas · Divisas ($) y Ref. (Bs.)
            </CardDescription>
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
                className="flex flex-col gap-1.5 rounded-xl border border-[var(--ps-border)] bg-white/80 px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-2"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ps-surface-subtle)] text-xs font-semibold text-[var(--ps-text-secondary)] ps-tabular">
                    {idx + 1}
                  </span>
                  {item.clientId ? (
                    <Link
                      href={`/clientes/${encodeURIComponent(item.clientId)}`}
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
                <div className="flex shrink-0 items-center justify-between gap-2 pl-8 sm:block sm:pl-0 sm:text-right ps-tabular">
                  <p className="text-xs font-bold text-[var(--ps-text)]">
                    <span className="text-[var(--ps-green-700)]">
                      ${formatNumberVe(item.divisasUsd)} div.
                    </span>
                    <span className="mx-1 text-[var(--ps-text-secondary)]">·</span>
                    <span className="text-sky-600">
                      ${formatNumberVe(item.refBsUsd)} ref.
                    </span>
                  </p>
                  <p className="text-[11px] text-[var(--ps-text-secondary)]">
                    {item.notesCount}{" "}
                    {item.notesCount === 1 ? "nota pagada" : "notas pagadas"}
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
