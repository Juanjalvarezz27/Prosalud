"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Ban,
  Banknote,
  Landmark,
  MapPin,
  Phone,
  Smartphone,
  Wallet,
} from "lucide-react";
import { AppShell } from "@/src/components/layout/app-shell";
import { DocumentPdfActions } from "@/src/components/pdf/document-pdf-actions";
import {
  Badge,
  Button,
  DualBalanceChoice,
  DualBalanceInline,
  Skeleton,
} from "@/src/components/ui";
import { getDeliveryNoteStatusMeta } from "@/src/lib/delivery-notes/status";
import type { PaymentMethodType } from "@/src/generated/prisma/client";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import { formatPhoneDisplay } from "@/src/lib/clients/normalize";
import {
  formatDateTimeVe,
  formatDateVe,
  getCaracasDayStartUtc,
} from "@/src/lib/dates";
import {
  buildDeliveryNoteWhatsAppMessage,
  buildPartialForaneoWhatsAppLabel,
  resolvePublicDocUrl,
} from "@/src/lib/whatsapp/share";
import { formatNumberVe } from "@/src/lib/format";
import {
  centsToNumber,
  convertRefCentsToBsCents,
  parseCents,
  parseRate,
} from "@/src/lib/money";
import type { DeliveryNoteDetail } from "@/src/lib/delivery-notes/queries";
import { RegisterPaymentModal } from "./register-payment-modal";

const PAYMENT_METHOD_LABEL: Record<PaymentMethodType, string> = {
  CASH_USD: "Efectivo $",
  TRANSFER_BS: "Transferencia Bs.",
  MOBILE_PAYMENT_BS: "Pago Móvil Bs.",
};

export { getDeliveryNoteStatusMeta };

export function DeliveryNoteDetailSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando detalle de nota">
      <div className="ps-layer-1 rounded-[var(--ps-radius-lg)] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <Skeleton className="h-6 w-36" />
          <Skeleton className="h-6 w-28" />
        </div>
        <Skeleton className="h-4 w-64" />
      </div>
      <div className="ps-layer-1 rounded-[var(--ps-radius-lg)] p-5 space-y-3">
        <Skeleton className="h-5 w-48" />
        <Skeleton rounded="lg" className="h-16 w-full" />
        <Skeleton rounded="lg" className="h-16 w-full" />
      </div>
    </div>
  );
}

export interface DeliveryNoteDetailViewProps {
  note: DeliveryNoteDetail;
  canCreatePayment?: boolean;
  embedded?: boolean;
  bcvIndicator?: BcvIndicatorData;
  userName?: string;
  userRole?: "admin" | "trabajador";
}

// Vista de detalle inmutable de nota de entrega con origen, saldo e historial de pagos (6.5 / 7.8)
export function DeliveryNoteDetailView({
  note,
  canCreatePayment = false,
  embedded = false,
  bcvIndicator,
  userName,
  userRole = "admin",
}: DeliveryNoteDetailViewProps) {
  const router = useRouter();
  const [payOpen, setPayOpen] = React.useState(false);
  const statusMeta = getDeliveryNoteStatusMeta(note.status);
  const isPaidReceipt = note.status === "PAID" && Boolean(note.paidBreakdown);

  const partialForaneo = React.useMemo(() => {
    if (note.totalBsForaneo != null) return null;
    const withForaneo = note.items.filter((i) => i.totalRefForaneo != null);
    if (withForaneo.length === 0 || note.bcvRate <= 0) return null;
    const refCents = withForaneo.reduce(
      (acc, i) => acc + parseCents(i.totalRefForaneo!.toFixed(2)),
      0n
    );
    const bsCents = convertRefCentsToBsCents(refCents, parseRate(note.bcvRate));
    return {
      count: withForaneo.length,
      totalItems: note.items.length,
      totalRef: centsToNumber(refCents),
      totalBs: centsToNumber(bsCents),
      firstProductName: withForaneo[0].description,
    };
  }, [note.totalBsForaneo, note.items, note.bcvRate]);

  const content = (
    <div className="space-y-5">
      {/* Banner de anulación (R11 / 6.6) */}
      {note.status === "VOIDED" ? (
        <div className="flex items-start gap-3 rounded-[var(--ps-radius-lg)] border border-[var(--ps-danger-border)] bg-[var(--ps-danger-bg)] p-4 text-[var(--ps-danger-text)]">
          <Ban className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="space-y-1 text-xs">
            <p className="text-sm font-semibold">Nota de entrega anulada</p>
            <p>
              <strong>Motivo:</strong> {note.voidReason ?? "—"}
            </p>
            <p>
              Anulada por <strong>{note.voidedByName ?? "Administrador"}</strong>
              {note.voidedAt ? ` el ${formatDateTimeVe(note.voidedAt)}` : ""}
            </p>
          </div>
        </div>
      ) : null}

      {/* Vínculo removido a petición del usuario: en Nota de Entrega no se enlaza de vuelta a la cotización */}

      {/* Cliente y estado */}
      <section className="ps-layer-1 rounded-[var(--ps-radius-lg)] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ps-text-secondary)]">
              Cliente
            </p>
            <h2 className="text-lg font-bold text-[var(--ps-text)]">
              {note.clientName}
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--ps-text-secondary)]">
              {note.clientRif ? (
                <span className="font-medium tabular-nums">
                  RIF · {note.clientRif}
                </span>
              ) : null}
              {note.clientPhone ? (
                <span className="flex items-center gap-1 tabular-nums">
                  <Phone className="h-3.5 w-3.5 text-[var(--ps-teal-700)]" />
                  {formatPhoneDisplay(note.clientPhone)}
                </span>
              ) : null}
              {note.clientAddress ? (
                <span className="flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-[var(--ps-teal-700)]" />
                  {note.clientAddress}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col items-start gap-1.5 border-t border-[var(--ps-border)] pt-3 sm:items-end sm:border-t-0 sm:pt-0">
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <Badge variant={note.paymentTerm === "CONTADO" ? "success" : "info"} hideDefaultIcon>
                {note.paymentTerm === "CONTADO" ? "Contado" : "Crédito"}
              </Badge>
              <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
            </div>
            <span className="text-[11px] font-medium tabular-nums text-[var(--ps-text-secondary)]">
              {note.paymentTerm === "CONTADO"
                ? "Pagada al emitir"
                : `Vence el ${formatDateVe(note.dueDate)}`}
            </span>
          </div>
        </div>
      </section>

      {/* Líneas congeladas con saldo referencial o tarifa aplicada al pagar */}
      <section className="space-y-3 sm:ps-layer-1 sm:rounded-[var(--ps-radius-lg)] sm:p-5">
        <div className="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-base font-semibold text-[var(--ps-text)]">
            Productos ({note.items.length})
          </h3>
          <span className="text-xs text-[var(--ps-text-secondary)]">
            {isPaidReceipt
              ? "Tarifa aplicada en el pago"
              : "Precios congelados al emitir"}
          </span>
        </div>

        <div className="space-y-2.5">
          {note.items.map((item) => {
            const summary = isPaidReceipt ? item.paymentSummary : null;
            return (
              <div
                key={item.id}
                className="flex flex-col gap-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[var(--ps-text)]">
                    {item.description}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums">
                    <span className="rounded-full border border-[var(--ps-border)] bg-white px-2 py-0.5 text-[11px] font-medium text-[var(--ps-text-secondary)]">
                      {item.quantity} {item.quantity === 1 ? "unidad" : "unidades"}
                    </span>
                  </div>
                  {item.discountLineRef > 0 ? (() => {
                    const lineDiscountDivisas = Math.max(
                      0,
                      Math.round((item.quantity * Number(item.priceDivisas) - item.totalDivisas) * 100) / 100
                    );
                    return (
                      <div className="mt-1">
                        <Badge variant="warning">
                          Descuento: {lineDiscountDivisas > 0 ? `-$${formatNumberVe(lineDiscountDivisas)} efec. · ` : ""}-${formatNumberVe(item.discountLineRef)} ref.
                        </Badge>
                      </div>
                    );
                  })() : null}
                </div>

                {summary ? (
                  <div className="w-full tabular-nums sm:w-auto sm:min-w-48">
                    {summary.mode === "BS_FORANEO" ? (
                      <div className="rounded-[var(--ps-radius-sm)] border border-indigo-200 bg-indigo-50/75 px-3 py-2 text-left sm:text-right">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                          Pagado en Bs. Foráneo
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-indigo-700">
                          {summary.bsPaid > 0
                            ? `${formatNumberVe(summary.bsPaid)} Bs.`
                            : item.totalRefForaneo != null
                              ? `$${formatNumberVe(item.totalRefForaneo)} foráneo`
                              : "Pagado en Bs."}
                        </p>
                        {summary.bsPaid > 0 && item.totalRefForaneo != null ? (
                          <p className="text-[11px] text-indigo-600/80">
                            ${formatNumberVe(item.totalRefForaneo)} ref. foráneo
                          </p>
                        ) : null}
                      </div>
                    ) : summary.mode === "BS_REF" ? (
                      <div className="rounded-[var(--ps-radius-sm)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/75 px-3 py-2 text-left sm:text-right">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ps-teal-700)]">
                          Pagado en Bs. Ref.
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-[var(--ps-teal-700)]">
                          {summary.bsPaid > 0
                            ? `${formatNumberVe(summary.bsPaid)} Bs.`
                            : `$${formatNumberVe(item.totalRef)} ref.`}
                        </p>
                        {summary.bsPaid > 0 ? (
                          <p className="text-[11px] text-[var(--ps-text-secondary)]">
                            ${formatNumberVe(item.totalRef)} ref.
                          </p>
                        ) : null}
                      </div>
                    ) : summary.mode === "CASH_USD" ? (
                      <div className="rounded-[var(--ps-radius-sm)] border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)]/75 px-3 py-2 text-left sm:text-right">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ps-green-800)]">
                          Pagado en Efectivo $
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-[var(--ps-green-800)]">
                          ${formatNumberVe(summary.cashUsdPaid)}
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-[var(--ps-radius-sm)] border border-[var(--ps-border)] bg-white px-3 py-2 text-left sm:text-right">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ps-text-secondary)]">
                          Pago mixto{summary.usedForaneo ? " · Foráneo" : ""}
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-[var(--ps-text)]">
                          <span className="text-[var(--ps-green-800)]">
                            ${formatNumberVe(summary.cashUsdPaid)}
                          </span>
                          {" + "}
                          <span className="text-[var(--ps-teal-700)]">
                            {summary.bsPaid > 0
                              ? `${formatNumberVe(summary.bsPaid)} Bs.`
                              : "Bs."}
                          </span>
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="w-full tabular-nums sm:w-auto sm:min-w-80">
                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-[var(--ps-radius-sm)] border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)]/70 px-2.5 py-2 text-center">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ps-green-800)]">
                          Divisas
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-[var(--ps-green-800)]">
                          ${formatNumberVe(item.totalDivisas)}
                        </p>
                      </div>
                      <div className="rounded-[var(--ps-radius-sm)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/70 px-2.5 py-2 text-center">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ps-teal-700)]">
                          Ref.
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-[var(--ps-teal-700)]">
                          ${formatNumberVe(item.totalRef)}
                        </p>
                      </div>
                      <div className="rounded-[var(--ps-radius-sm)] border border-indigo-200 bg-indigo-50/70 px-2.5 py-2 text-center">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                          Foráneo
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-indigo-700">
                          {item.totalRefForaneo != null
                            ? `$${formatNumberVe(item.totalRefForaneo)}`
                            : "—"}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Recibo de pago real (si está pagada) o totales congelados + saldo pendiente */}
      <section className="ps-layer-2 rounded-[var(--ps-radius-xl)] border border-[var(--ps-border)] p-4 sm:p-5 space-y-4">
        {isPaidReceipt && note.paidBreakdown ? (
          <>
            <div className="flex flex-col gap-4 rounded-[var(--ps-radius-lg)] border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)]/55 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ps-green-800)]">
                    {note.paidBreakdown.mode === "CASH_USD"
                      ? "Total cancelado · Efectivo $"
                      : note.paidBreakdown.mode === "BS"
                        ? "Total cancelado · Bolívares"
                        : "Total cancelado · Pago mixto ($ + Bs.)"}
                  </p>
                  {note.paidBreakdown.usedForaneo ? (
                    <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                      Incluye tarifa Foráneo
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-baseline gap-2.5 tabular-nums">
                  {note.paidBreakdown.totalCashUsd > 0 ? (
                    <span className="text-2xl font-bold text-[var(--ps-green-800)]">
                      ${formatNumberVe(note.paidBreakdown.totalCashUsd)}
                    </span>
                  ) : null}
                  {note.paidBreakdown.totalCashUsd > 0 && note.paidBreakdown.totalBs > 0 ? (
                    <span className="text-sm font-semibold text-[var(--ps-text-secondary)]">
                      +
                    </span>
                  ) : null}
                  {note.paidBreakdown.totalBs > 0 ? (
                    <span className="text-2xl font-bold text-[var(--ps-teal-700)]">
                      {formatNumberVe(note.paidBreakdown.totalBs)} Bs.
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="border-t border-[var(--ps-green-border)]/60 pt-3 text-left sm:border-t-0 sm:border-l sm:pl-4 sm:pt-0 sm:text-right tabular-nums">
                <p className="text-xs font-medium text-[var(--ps-text-secondary)]">
                  Tasa BCV pago · {formatDateVe(getCaracasDayStartUtc(note.bcvRateDate))}
                </p>
                <p className="mt-0.5 text-lg font-bold text-[var(--ps-text)]">
                  {formatNumberVe(note.bcvRate, 2)} Bs/$
                </p>
                <p className="mt-0.5 text-xs font-semibold text-[var(--ps-green-800)]">
                  Saldada · Saldo pendiente $0,00
                </p>
              </div>
            </div>

            <details className="group rounded-[var(--ps-radius-md)] border border-[var(--ps-border)]/70 bg-[var(--ps-surface-subtle)]/70 px-3.5 py-2.5 text-xs text-[var(--ps-text-secondary)]">
              <summary className="cursor-pointer select-none font-medium text-[var(--ps-text-secondary)] hover:text-[var(--ps-text)]">
                Ver precios de lista originales al emitir
              </summary>
              <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[var(--ps-border)]/70 pt-3 sm:grid-cols-3 tabular-nums">
                <div>
                  <p className="text-[11px]">Lista Divisas ($)</p>
                  <p className="font-semibold text-[var(--ps-green-800)]">
                    ${formatNumberVe(note.totalDivisas)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px]">Lista Bs. (${formatNumberVe(note.totalRef)} ref.)</p>
                  <p className="font-semibold text-[var(--ps-teal-700)]">
                    {formatNumberVe(note.totalBs)} Bs.
                  </p>
                </div>
                <div>
                  <p className="text-[11px]">Lista Bs. Foráneo</p>
                  <p className="font-semibold text-indigo-700">
                    {note.totalBsForaneo != null
                      ? `${formatNumberVe(note.totalBsForaneo)} Bs.`
                      : partialForaneo
                        ? `${formatNumberVe(partialForaneo.totalBs)} Bs. (${partialForaneo.count}/${partialForaneo.totalItems})`
                        : "—"}
                  </p>
                </div>
              </div>
            </details>
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 sm:gap-4">
              <div className="text-left sm:text-center">
                <p className="text-[11px] sm:text-xs text-[var(--ps-text-secondary)]">
                  Total Divisas ($)
                </p>
                <p className="mt-0.5 text-xl sm:text-2xl font-bold tabular-nums text-[var(--ps-green-800)]">
                  ${formatNumberVe(note.totalDivisas)}
                </p>
              </div>

              <div className="text-left sm:text-center">
                <p className="text-[11px] sm:text-xs text-[var(--ps-text-secondary)]">
                  Total Bs (${formatNumberVe(note.totalRef)} ref.)
                </p>
                <p className="mt-0.5 text-xl sm:text-2xl font-bold tabular-nums text-[var(--ps-teal-700)]">
                  {formatNumberVe(note.totalBs)} Bs.
                </p>
              </div>

              <div className="col-span-2 min-w-0 text-left sm:col-span-1 sm:text-center">
                <p className="text-[11px] sm:text-xs text-[var(--ps-text-secondary)]">
                  {note.totalRefForaneo != null
                    ? `Total Bs Foráneo ($${formatNumberVe(note.totalRefForaneo)} ref.)`
                    : partialForaneo
                      ? `Bs Foráneo ($${formatNumberVe(partialForaneo.totalRef)} · ${partialForaneo.count}/${partialForaneo.totalItems})`
                      : "Total Bs Foráneo"}
                </p>
                <p className="mt-0.5 text-xl sm:text-2xl font-bold tabular-nums text-indigo-700">
                  {note.totalBsForaneo != null
                    ? `${formatNumberVe(note.totalBsForaneo)} Bs.`
                    : partialForaneo
                      ? `${formatNumberVe(partialForaneo.totalBs)} Bs.`
                      : "—"}
                </p>
                {partialForaneo ? (
                  <p
                    title={partialForaneo.firstProductName}
                    className="mt-0.5 max-w-full truncate text-[11px] text-[var(--ps-text-secondary)] sm:mx-auto"
                  >
                    Solo {partialForaneo.firstProductName}
                    {partialForaneo.count > 1 ? ` (+${partialForaneo.count - 1})` : ""}
                  </p>
                ) : null}
              </div>

              <div className="col-span-2 border-t border-[var(--ps-border)] pt-2.5 text-left sm:col-span-1 sm:border-t-0 sm:pt-0 sm:text-center">
                <p className="flex flex-wrap items-baseline justify-start sm:justify-center gap-x-1.5 text-xs font-medium text-[var(--ps-text-secondary)]">
                  <span>
                    {note.status === "VOIDED"
                      ? "Tasa BCV emisión"
                      : "Tasa BCV vigente"}
                  </span>
                  <span className="text-[11px] font-normal tabular-nums">
                    · {formatDateVe(getCaracasDayStartUtc(note.bcvRateDate))}
                  </span>
                </p>
                <p className="mt-0.5 text-base sm:text-2xl font-semibold sm:font-bold tabular-nums text-[var(--ps-text)]">
                  {formatNumberVe(note.bcvRate, 2)} Bs/$
                </p>
                {note.discountTotalRef > 0 ? (() => {
                  const globalDiscountDivisas = Math.max(
                    0,
                    Math.round(
                      (note.items.reduce((sum, item) => sum + item.totalDivisas, 0) -
                        note.totalDivisas) *
                        100
                    ) / 100
                  );
                  return (
                    <p className="mt-1 text-left sm:text-center text-xs font-medium text-[var(--ps-warn-text)]">
                      Descuento global: {globalDiscountDivisas > 0 ? `-$${formatNumberVe(globalDiscountDivisas)} efec. · ` : ""}-${formatNumberVe(note.discountTotalRef)} ref.
                    </p>
                  );
                })() : null}
              </div>
            </div>

            {note.status !== "VOIDED" && note.pendingRefBalance > 0 ? (
              <div className="border-t border-[var(--ps-border)] pt-3.5">
                <span className="mb-2 block text-xs font-semibold text-[var(--ps-text)]">
                  Saldo pendiente por cobrar
                </span>
                <DualBalanceChoice
                  compact
                  divisas={note.pendingDivisas}
                  refAmount={note.pendingRefBalance}
                  bcvRate={bcvIndicator?.hasRate ? bcvIndicator.value : null}
                />
              </div>
            ) : null}
          </>
        )}
      </section>

      {note.notes ? (
        <section className="space-y-1.5 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-3.5 sm:ps-layer-1 sm:rounded-[var(--ps-radius-lg)] sm:border-0 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ps-text-secondary)]">
            Observaciones de entrega
          </p>
          <p className="whitespace-pre-line text-sm text-[var(--ps-text)]">
            {note.notes}
          </p>
        </section>
      ) : null}

      {/* Historial de pagos registrados (7.8) */}
      <section className="space-y-3 border-t border-[var(--ps-border)] pt-4 sm:border-t-0 sm:ps-layer-1 sm:rounded-[var(--ps-radius-lg)] sm:p-5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
          <h3 className="flex items-center gap-2 text-base font-semibold text-[var(--ps-text)]">
            <Wallet className="h-4 w-4 shrink-0 text-[var(--ps-teal-700)]" />
            <span>Pagos y abonos ({note.payments.length})</span>
          </h3>
          {note.pendingRefBalance > 0 && note.status !== "VOIDED" ? (
            <span className="text-xs font-medium text-[var(--ps-text-secondary)]">
              Por cobrar:{" "}
              <DualBalanceInline
                divisas={note.pendingDivisas}
                refAmount={note.pendingRefBalance}
                bcvRate={bcvIndicator?.hasRate ? bcvIndicator.value : null}
              />
            </span>
          ) : null}
        </div>

        {note.payments.length === 0 ? (
          <p className="rounded-[var(--ps-radius-md)] bg-[var(--ps-surface-subtle)] px-3.5 py-3 text-xs text-[var(--ps-text-secondary)]">
            Aún no se han registrado pagos o abonos para esta nota de entrega.
          </p>
        ) : (
          <div className="space-y-3">
            {note.payments.map((payment, index) => {
              const isCashOnly = payment.totalCashUsd > 0 && payment.totalBs === 0;
              const isBsOnly = payment.totalBs > 0 && payment.totalCashUsd === 0;

              return (
                <div
                  key={payment.id}
                  className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)]/75 p-4 space-y-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ps-border)]/80 pb-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white border border-[var(--ps-border)] text-xs font-bold tabular-nums text-[var(--ps-teal-700)] shadow-xs">
                        #{note.payments.length - index}
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-[var(--ps-text)] tabular-nums">
                          {formatDateTimeVe(payment.paidAt)}
                        </p>
                        <p className="text-xs text-[var(--ps-text-secondary)]">
                          Por <span className="font-medium text-[var(--ps-text)]">{payment.creatorName}</span> · Tasa BCV{" "}
                          <span className="font-medium tabular-nums text-[var(--ps-text)]">
                            {formatNumberVe(payment.bcvRate, 2)} Bs/$
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-0.5 tabular-nums">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {isCashOnly ? (
                          <span className="text-base font-bold text-[var(--ps-green-800)]">
                            ${formatNumberVe(payment.totalCashUsd)}
                          </span>
                        ) : isBsOnly ? (
                          <span className="text-base font-bold text-[var(--ps-teal-700)]">
                            {formatNumberVe(payment.totalBs)} Bs.
                          </span>
                        ) : (
                          <>
                            <span className="text-base font-bold text-[var(--ps-green-800)]">
                              ${formatNumberVe(payment.totalCashUsd)}
                            </span>
                            <span className="text-xs font-semibold text-[var(--ps-text-secondary)]">
                              +
                            </span>
                            <span className="text-base font-bold text-[var(--ps-teal-700)]">
                              {formatNumberVe(payment.totalBs)} Bs.
                            </span>
                          </>
                        )}
                      </div>
                      {note.status !== "PAID" && payment.totalRefCanceled > 0 ? (
                        <span className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                          Abonó ${formatNumberVe(payment.totalRefCanceled)} ref.
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[repeat(auto-fit,minmax(220px,1fr))] tabular-nums">
                    {payment.methods.map((m) => {
                      const isCash = m.method === "CASH_USD";
                      const MethodIcon = isCash
                        ? Banknote
                        : m.method === "MOBILE_PAYMENT_BS"
                          ? Smartphone
                          : Landmark;

                      return (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-3 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white px-3.5 py-2.5 shadow-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                isCash
                                  ? "bg-[var(--ps-green-soft)] text-[var(--ps-green-800)]"
                                  : "bg-[var(--ps-teal-soft)] text-[var(--ps-teal-700)]"
                              }`}
                            >
                              <MethodIcon className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[var(--ps-text)]">
                                {PAYMENT_METHOD_LABEL[m.method]}
                              </p>
                              {m.reference ? (
                                <p className="truncate text-[11px] font-medium text-[var(--ps-teal-700)]">
                                  Ref. #{m.reference}
                                </p>
                              ) : null}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 text-sm font-bold ${
                              isCash
                                ? "text-[var(--ps-green-800)]"
                                : "text-[var(--ps-teal-700)]"
                            }`}
                          >
                            {isCash
                              ? `$${formatNumberVe(m.amount)}`
                              : `${formatNumberVe(m.amount)} Bs.`}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {payment.mode === "BY_PRODUCTS" &&
                  payment.allocations &&
                  payment.allocations.length > 0 ? (
                    <div className="border-t border-[var(--ps-border)]/70 pt-2.5 space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ps-text-secondary)]">
                        Aplicación por producto
                      </p>
                      <div className="flex flex-wrap gap-1.5 tabular-nums">
                        {payment.allocations.map((alloc) => {
                          const label =
                            alloc.cashUsdApplied > 0 && alloc.bsApplied > 0
                              ? `Mixto: $${formatNumberVe(alloc.cashUsdApplied)} + ${formatNumberVe(alloc.bsApplied)} Bs.`
                              : alloc.cashUsdApplied > 0
                                ? `Efectivo $${formatNumberVe(alloc.cashUsdApplied)}`
                                : alloc.usedForaneo
                                  ? `Bs. Foráneo ${formatNumberVe(alloc.bsApplied)} Bs.`
                                  : alloc.bsApplied > 0
                                    ? `Bs. Ref. ${formatNumberVe(alloc.bsApplied)} Bs.`
                                    : `Bs. ($${formatNumberVe(alloc.refCanceledByBs)} ref.)`;
                          const tone =
                            alloc.usedForaneo
                              ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                              : alloc.cashUsdApplied > 0 && alloc.bsApplied === 0
                                ? "border-[var(--ps-green-border)] bg-[var(--ps-green-soft)] text-[var(--ps-green-800)]"
                                : "border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] text-[var(--ps-teal-700)]";
                          return (
                            <span
                              key={alloc.deliveryNoteItemId}
                              className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${tone}`}
                            >
                              <span className="truncate max-w-44 font-semibold">
                                {alloc.description || "Producto"}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="shrink-0">{label}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );

  if (embedded) return content;

  const canPayNow =
    canCreatePayment && note.status !== "VOIDED" && note.pendingRefBalance > 0;

  return (
    <AppShell
      title={`Nota N° ${note.noteNumber}`}
      subtitle={`Emitida el ${formatDateTimeVe(note.issuedAt)} · Por ${note.creatorName}`}
      bcvIndicator={bcvIndicator}
      userName={userName}
      userRole={userRole}
      headerActions={
        <div className="grid w-full grid-cols-2 gap-2 [&>*]:w-full [&_button]:w-full [&>*:last-child:nth-child(odd)]:col-span-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:[&>*]:w-auto sm:[&_button]:w-auto">
          <Link href="/notas">
            <Button size="sm" variant="secondary" className="gap-1.5">
              <ArrowLeft className="h-4 w-4" />
              <span>Volver al listado</span>
            </Button>
          </Link>
          <DocumentPdfActions
            title={`PDF · Nota N° ${note.noteNumber}`}
            filename={`Nota-${note.noteNumber}.pdf`}
            pdfUrl={`/api/delivery-notes/${note.id}/pdf`}
            cacheKey={`${note.id}:${note.status}:${note.payments.length}:${note.pendingRefBalance}`}
            isVoided={note.status === "VOIDED"}
            successMessage={`PDF de Nota N° ${note.noteNumber} descargado.`}
            whatsappShare={{
              clientName: note.clientName,
              clientPhone: note.clientPhone,
              shareTitle: `Nota de Entrega N° ${note.noteNumber}`,
              publicSharePath: note.publicSharePath,
              message: () =>
                buildDeliveryNoteWhatsAppMessage({
                  noteNumber: note.noteNumber,
                  clientName: note.clientName,
                  totalDivisas: note.totalDivisas,
                  totalBs: note.totalBs,
                  totalBsForaneo: note.totalBsForaneo,
                  partialForaneoLabel:
                    note.totalBsForaneo == null
                      ? buildPartialForaneoWhatsAppLabel(note.items, note.bcvRate)
                      : null,
                  bcvRate: note.bcvRate,
                  pendingRefBalance: note.pendingRefBalance,
                  pendingDivisas: note.pendingDivisas,
                  paidBreakdown: note.paidBreakdown,
                  dueDate: note.dueDate,
                  isVoided: note.status === "VOIDED",
                  publicUrl: resolvePublicDocUrl(note.publicSharePath),
                }),
            }}
          />
          {canPayNow ? (
            <Button
              size="sm"
              variant="primary"
              className="gap-1.5"
              onClick={() => setPayOpen(true)}
            >
              <Wallet className="h-4 w-4" />
              <span>Registrar pago</span>
            </Button>
          ) : null}
        </div>
      }
    >
      {content}
      {canPayNow ? (
        <RegisterPaymentModal
          note={note}
          open={payOpen}
          bcvIndicator={bcvIndicator}
          onClose={() => setPayOpen(false)}
          onPaid={() => router.refresh()}
        />
      ) : null}
    </AppShell>
  );
}
