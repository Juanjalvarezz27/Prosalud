import Link from "next/link";
import { Banknote, Landmark, Smartphone } from "lucide-react";
import {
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
  receivables?: DashboardReceivablesSnapshot;
}

export function PaymentMethodsCard({
  paymentMethods,
}: PaymentMethodsCardProps) {
  return (
    <Card layer={1} padding="lg">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <CardHeader>
          <CardTitle>Cobros por método de pago</CardTitle>
          <CardDescription>
            Ingresos recibidos en el período seleccionado (excluye notas anuladas)
          </CardDescription>
        </CardHeader>
        <Link
          href="/cobranza"
          className="text-xs font-semibold text-[var(--ps-green-700)] hover:underline"
        >
          Ir a cobranza →
        </Link>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-[var(--ps-border)] bg-white/80 p-4">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--ps-text-secondary)]">
            <span>Efectivo $</span>
            <Banknote className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-xl font-bold text-[var(--ps-text)] ps-tabular">
            ${formatNumberVe(paymentMethods.cashUsd)}
          </p>
          <p className="mt-0.5 text-xs text-[var(--ps-text-secondary)] ps-tabular">
            {paymentMethods.cashUsdPaymentsCount}{" "}
            {paymentMethods.cashUsdPaymentsCount === 1 ? "registro" : "registros"}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--ps-border)] bg-white/80 p-4">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--ps-text-secondary)]">
            <span>Transferencia</span>
            <Landmark className="h-4 w-4 text-sky-600" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-xl font-bold text-[var(--ps-text)] ps-tabular">
            {formatNumberVe(paymentMethods.transferBs)} Bs.
          </p>
          <p className="mt-0.5 text-xs text-[var(--ps-text-secondary)] ps-tabular">
            {paymentMethods.transferBsPaymentsCount}{" "}
            {paymentMethods.transferBsPaymentsCount === 1 ? "registro" : "registros"}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--ps-border)] bg-white/80 p-4">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--ps-text-secondary)]">
            <span>Pago móvil</span>
            <Smartphone className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-xl font-bold text-[var(--ps-text)] ps-tabular">
            {formatNumberVe(paymentMethods.mobilePaymentBs)} Bs.
          </p>
          <p className="mt-0.5 text-xs text-[var(--ps-text-secondary)] ps-tabular">
            {paymentMethods.mobilePaymentBsPaymentsCount}{" "}
            {paymentMethods.mobilePaymentBsPaymentsCount === 1
              ? "registro"
              : "registros"}
          </p>
        </div>
      </div>
    </Card>
  );
}
