import Link from "next/link";
import { Banknote, Landmark, Smartphone } from "lucide-react";
import {
  Badge,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/src/components/ui";
import type {
  DashboardReceivablesSnapshot,
  PaymentMethodBreakdown,
} from "@/src/lib/dashboard/queries";
import { formatNumberVe } from "@/src/lib/format";

interface PaymentMethodsCardProps {
  paymentMethods: PaymentMethodBreakdown;
  receivables: DashboardReceivablesSnapshot;
}

export function PaymentMethodsCard({
  paymentMethods,
  receivables,
}: PaymentMethodsCardProps) {
  return (
    <Card layer={1} padding="lg" className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="lg:col-span-6">
        <CardHeader>
          <CardTitle>Cobros por método de pago</CardTitle>
          <CardDescription>
            Ingresos recibidos en el período seleccionado (excluye notas anuladas)
          </CardDescription>
        </CardHeader>

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
          <div className="rounded-2xl border border-[var(--ps-border)] bg-white/80 p-3.5">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--ps-text-secondary)]">
              <span>Efectivo $</span>
              <Banknote className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            </div>
            <p className="mt-1.5 text-lg font-bold text-[var(--ps-text)] ps-tabular">
              ${formatNumberVe(paymentMethods.cashUsd)}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--ps-text-secondary)] ps-tabular">
              {paymentMethods.cashUsdPaymentsCount}{" "}
              {paymentMethods.cashUsdPaymentsCount === 1 ? "registro" : "registros"}
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--ps-border)] bg-white/80 p-3.5">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--ps-text-secondary)]">
              <span>Transferencia</span>
              <Landmark className="h-4 w-4 text-sky-600" aria-hidden="true" />
            </div>
            <p className="mt-1.5 text-lg font-bold text-[var(--ps-text)] ps-tabular">
              {formatNumberVe(paymentMethods.transferBs)} Bs.
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--ps-text-secondary)] ps-tabular">
              {paymentMethods.transferBsPaymentsCount}{" "}
              {paymentMethods.transferBsPaymentsCount === 1 ? "registro" : "registros"}
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--ps-border)] bg-white/80 p-3.5">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--ps-text-secondary)]">
              <span>Pago móvil</span>
              <Smartphone className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            </div>
            <p className="mt-1.5 text-lg font-bold text-[var(--ps-text)] ps-tabular">
              {formatNumberVe(paymentMethods.mobilePaymentBs)} Bs.
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--ps-text-secondary)] ps-tabular">
              {paymentMethods.mobilePaymentBsPaymentsCount}{" "}
              {paymentMethods.mobilePaymentBsPaymentsCount === 1
                ? "registro"
                : "registros"}
            </p>
          </div>
        </div>
      </div>

      <div className="border-t border-[var(--ps-border)] pt-5 lg:col-span-6 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <CardHeader>
            <CardTitle>Estado actual de cuentas por cobrar</CardTitle>
            <CardDescription>
              Saldos vigentes al día de hoy en $ referenciales y efectivo $
            </CardDescription>
          </CardHeader>
          <Link
            href="/cobranza"
            className="text-xs font-semibold text-[var(--ps-green-700)] hover:underline"
          >
            Ir a cobranza →
          </Link>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="rounded-2xl border border-[var(--ps-border)] bg-white/80 p-3.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-[var(--ps-text-secondary)]">
                Total por cobrar
              </span>
              <Badge variant="neutral" className="ps-tabular">
                {receivables.openCount}
              </Badge>
            </div>
            <p className="mt-1.5 text-lg font-bold text-[var(--ps-text)] ps-tabular">
              ${formatNumberVe(receivables.totalReceivableRef)}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--ps-text-secondary)] ps-tabular">
              Divisas: ${formatNumberVe(receivables.totalReceivableDivisas)}
            </p>
          </div>

          <div className="rounded-2xl border border-rose-200/80 bg-rose-50/40 p-3.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-rose-800">Vencida</span>
              <Badge
                variant={receivables.overdueCount > 0 ? "danger" : "neutral"}
                className="ps-tabular"
              >
                {receivables.overdueCount}
              </Badge>
            </div>
            <p className="mt-1.5 text-lg font-bold text-rose-800 ps-tabular">
              ${formatNumberVe(receivables.totalOverdueRef)}
            </p>
            <p className="mt-0.5 text-[11px] text-rose-700/80 ps-tabular">
              Divisas: ${formatNumberVe(receivables.totalOverdueDivisas)}
            </p>
          </div>

          <div className="rounded-2xl border border-amber-200/80 bg-amber-50/40 p-3.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-amber-800">
                Próx. a vencer
              </span>
              <Badge
                variant={receivables.dueSoonCount > 0 ? "warning" : "neutral"}
                className="ps-tabular"
              >
                {receivables.dueSoonCount}
              </Badge>
            </div>
            <p className="mt-1.5 text-lg font-bold text-amber-900 ps-tabular">
              ${formatNumberVe(receivables.totalDueSoonRef)}
            </p>
            <p className="mt-0.5 text-[11px] text-amber-800/80 ps-tabular">
              Divisas: ${formatNumberVe(receivables.totalDueSoonDivisas)}
            </p>
          </div>
        </div>
      </div>
    </Card>
  );
}
