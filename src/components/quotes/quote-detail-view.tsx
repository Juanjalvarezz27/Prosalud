"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  FileCheck2,
  MapPin,
  Pencil,
  Phone,
  User,
} from "lucide-react";
import { AppShell } from "@/src/components/layout/app-shell";
import { DocumentPdfActions } from "@/src/components/pdf/document-pdf-actions";
import { Badge, Button, Skeleton, type BadgeVariant } from "@/src/components/ui";
import { ConvertQuoteModal } from "./convert-quote-modal";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import { formatPhoneDisplay } from "@/src/lib/clients/normalize";
import {
  formatDateTimeVe,
  formatDateVe,
  getCaracasDayStartUtc,
  getQuoteValidUntil,
} from "@/src/lib/dates";
import { formatNumberVe } from "@/src/lib/format";
import {
  centsToNumber,
  convertRefCentsToBsCents,
  parseCents,
  parseRate,
} from "@/src/lib/money";
import type { QuoteDetail } from "@/src/lib/quotes/queries";
import {
  buildPartialForaneoWhatsAppLabel,
  buildQuoteWhatsAppMessage,
  resolvePublicDocUrl,
} from "@/src/lib/whatsapp/share";

export interface QuoteDetailViewProps {
  quote: QuoteDetail;
  canEdit: boolean;
  canCreateClient?: boolean;
  embedded?: boolean;
  bcvIndicator?: BcvIndicatorData;
  userName?: string;
  userRole?: "admin" | "trabajador";
}

export function QuoteDetailSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando detalle de cotización">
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

// Vista de detalle inmutable de cotización con estado de conversión y acciones (5.7)
export function QuoteDetailView({
  quote,
  canEdit,
  canCreateClient = true,
  embedded = false,
  bcvIndicator,
  userName,
  userRole = "admin",
}: QuoteDetailViewProps) {
  const [convertOpen, setConvertOpen] = React.useState(false);

  const partialForaneo = React.useMemo(() => {
    if (quote.totalBsForaneo != null) return null;
    const withForaneo = quote.items.filter((i) => i.totalRefForaneo != null);
    if (withForaneo.length === 0 || quote.bcvRate <= 0) return null;
    const refCents = withForaneo.reduce(
      (acc, i) => acc + parseCents(i.totalRefForaneo!.toFixed(2)),
      0n
    );
    const bsCents = convertRefCentsToBsCents(refCents, parseRate(quote.bcvRate));
    return {
      count: withForaneo.length,
      totalItems: quote.items.length,
      totalRef: centsToNumber(refCents),
      totalBs: centsToNumber(bsCents),
      firstProductName: withForaneo[0].description,
    };
  }, [quote.totalBsForaneo, quote.items, quote.bcvRate]);

  const detailContent = (
    <div className="space-y-5">
      {/* Banner de conversión si ya pasó a Nota de Entrega (R3 / 5.7) */}
      {quote.isConverted ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--ps-radius-lg)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] p-4 text-[var(--ps-teal-800)]">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <div>
              <p className="text-sm font-semibold">
                Convertida en Nota N° {quote.convertedToNoteNumber ?? "—"}
              </p>
              <p className="text-xs">
                Esta cotización es de solo lectura.
              </p>
            </div>
          </div>
          {quote.convertedToDeliveryNoteId ? (
            <Link href={`/notas/${quote.convertedToDeliveryNoteId}`}>
              <Button size="sm" variant="secondary">
                Ver Nota N° {quote.convertedToNoteNumber}
              </Button>
            </Link>
          ) : null}
        </div>
      ) : null}

      {/* Resumen de cliente y vigencia */}
      <section className="ps-layer-1 rounded-[var(--ps-radius-lg)] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ps-text-secondary)]">
              Cliente
            </p>
            <h2 className="text-lg font-bold text-[var(--ps-text)]">
              {quote.clientName}
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--ps-text-secondary)]">
              {quote.clientRif ? (
                <span className="font-medium tabular-nums">
                  RIF · {quote.clientRif}
                </span>
              ) : null}
              {quote.clientPhone ? (
                <span className="flex items-center gap-1 tabular-nums">
                  <Phone className="h-3.5 w-3.5 text-[var(--ps-teal-700)]" />
                  {formatPhoneDisplay(quote.clientPhone)}
                </span>
              ) : null}
              {quote.clientAddress ? (
                <span className="flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-[var(--ps-teal-700)]" />
                  {quote.clientAddress}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col items-start gap-1.5 border-t border-[var(--ps-border)] pt-3 sm:items-end sm:border-t-0 sm:pt-0">
            {quote.isConverted ? (
                <Badge variant="info">
                  Convertida en Nota N° {quote.convertedToNoteNumber ?? "—"}
                </Badge>
          ) : (
          <>
            <Badge variant={quote.validity.badgeVariant as BadgeVariant}>
              {quote.validity.label}
            </Badge>
            <span className="text-[11px] font-medium tabular-nums text-[var(--ps-text-secondary)]">
              Válida hasta el {formatDateVe(getQuoteValidUntil(quote.createdAt))}
            </span>
          </>
              )}
          <span className="flex items-center gap-1.5 text-xs text-[var(--ps-text-secondary)]">
            <User className="h-3.5 w-3.5 text-[var(--ps-teal-700)]" />
            {quote.creatorName}
            <span>·</span>
            <Calendar className="h-3.5 w-3.5 text-[var(--ps-teal-700)]" />
            {formatDateVe(quote.createdAt)}
          </span>
        </div>
    </div>
      </section >

    {/* Líneas con precios congelados (R2 / R3 / 5.7) */ }
    < section className = "space-y-3 sm:ps-layer-1 sm:rounded-[var(--ps-radius-lg)] sm:p-5" >
        <div className="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-base font-semibold text-[var(--ps-text)]">
            Productos ({quote.items.length})
          </h3>
          <span className="text-xs text-[var(--ps-text-secondary)]">
            {quote.isConverted
              ? "Precios congelados al emitir"
              : "Precios en $ fijos · Bs. al BCV del día"}
          </span>
        </div>

        <div className="space-y-2.5">
          {quote.items.map((item) => (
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

              <div className="grid w-full grid-cols-3 gap-2 tabular-nums sm:w-auto sm:min-w-80">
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
          ))}
        </div>
      </section >

    {/* Totales dobles congelados y tasa BCV original (R2 / R3 / R16) */ }
    < section className = "ps-layer-2 rounded-[var(--ps-radius-xl)] border border-[var(--ps-border)] p-4 sm:p-5 space-y-3" >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 sm:gap-4">
        <div className="text-left sm:text-center">
          <p className="text-[11px] sm:text-xs text-[var(--ps-text-secondary)]">
            Total en efectivo $
          </p>
          <p className="mt-0.5 text-xl sm:text-2xl font-bold tabular-nums text-[var(--ps-green-800)]">
            ${formatNumberVe(quote.totalDivisas)}
          </p>
        </div>

        <div className="text-left sm:text-center">
          <p className="text-[11px] sm:text-xs text-[var(--ps-text-secondary)]">
            Total en Bs (${formatNumberVe(quote.totalRef)} ref.)
          </p>
          <p className="mt-0.5 text-xl sm:text-2xl font-bold tabular-nums text-[var(--ps-teal-700)]">
            {formatNumberVe(quote.totalBs)} Bs.
          </p>
        </div>

        <div className="col-span-2 min-w-0 text-left sm:col-span-1 sm:text-center">
          <p className="text-[11px] sm:text-xs text-[var(--ps-text-secondary)]">
            {quote.totalRefForaneo != null
              ? `Total Bs Foráneo ($${formatNumberVe(quote.totalRefForaneo)} ref.)`
              : partialForaneo
                ? `Bs Foráneo ($${formatNumberVe(partialForaneo.totalRef)} · ${partialForaneo.count}/${partialForaneo.totalItems})`
                : "Total Bs Foráneo"}
          </p>
          <p className="mt-0.5 text-xl sm:text-2xl font-bold tabular-nums text-indigo-700">
            {quote.totalBsForaneo != null
              ? `${formatNumberVe(quote.totalBsForaneo)} Bs.`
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
            <span>Tasa BCV</span>
            <span className="text-[11px] font-normal tabular-nums">
              · {formatDateVe(getCaracasDayStartUtc(quote.bcvRateDate))}
            </span>
          </p>
          <p className="mt-0.5 text-base font-semibold tabular-nums text-[var(--ps-text)]">
            {formatNumberVe(quote.bcvRate, 2)} Bs/$
          </p>
          {quote.discountTotalRef > 0 ? (() => {
            const globalDiscountDivisas = Math.max(
              0,
              Math.round(
                (quote.items.reduce((sum, item) => sum + item.totalDivisas, 0) -
                  quote.totalDivisas) *
                  100
              ) / 100
            );
            return (
              <p className="mt-1 text-xs font-medium text-[var(--ps-warn-text)]">
                Descuento global: {globalDiscountDivisas > 0 ? `-$${formatNumberVe(globalDiscountDivisas)} efec. · ` : ""}-${formatNumberVe(quote.discountTotalRef)} ref.
              </p>
            );
          })() : null}
        </div>
      </div>
      </section >
    </div >
  );

  if (embedded) return detailContent;

  return (
    <AppShell
      title={quote.quoteNumber}
      subtitle={`Emitida el ${formatDateTimeVe(quote.createdAt)} · Por ${quote.creatorName}`}
      bcvIndicator={bcvIndicator}
      userName={userName}
      userRole={userRole}
      headerActions={
        <div className="grid w-full grid-cols-2 gap-2 [&>*]:w-full [&_button]:w-full [&>*:last-child:nth-child(odd)]:col-span-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:[&>*]:w-auto sm:[&_button]:w-auto">
          <Link href="/cotizaciones">
            <Button size="sm" variant="secondary" className="gap-1.5">
              <ArrowLeft className="h-4 w-4" />
              <span>Volver</span>
            </Button>
          </Link>

          <DocumentPdfActions
            title={`PDF · ${quote.quoteNumber}`}
            filename={`${quote.quoteNumber}.pdf`}
            pdfUrl={`/api/quotes/${quote.id}/pdf`}
            cacheKey={`${quote.id}:${quote.isConverted}:${quote.bcvRateDate}:${quote.bcvRate}:${quote.totalRef}:${quote.items.length}`}
            successMessage={`PDF ${quote.quoteNumber} descargado.`}
            whatsappShare={{
              clientName: quote.clientName,
              clientPhone: quote.clientPhone,
              shareTitle: `Cotización ${quote.quoteNumber}`,
              publicSharePath: quote.publicSharePath,
              message: () =>
                buildQuoteWhatsAppMessage({
                  quoteNumber: quote.quoteNumber,
                  clientName: quote.clientName,
                  totalDivisas: quote.totalDivisas,
                  totalBs: quote.totalBs,
                  totalBsForaneo: quote.totalBsForaneo,
                  partialForaneoLabel:
                    quote.totalBsForaneo == null
                      ? buildPartialForaneoWhatsAppLabel(quote.items, quote.bcvRate)
                      : null,
                  bcvRate: quote.bcvRate,
                  createdAt: quote.createdAt,
                  isConverted: quote.isConverted,
                  publicUrl: resolvePublicDocUrl(quote.publicSharePath),
                }),
            }}
          />

          {canEdit && !quote.isConverted ? (
            <>
              <Button
                size="sm"
                variant="primary"
                className="gap-1.5"
                onClick={() => setConvertOpen(true)}
              >
                <FileCheck2 className="h-4 w-4" />
                <span>Convertir en nota</span>
              </Button>
              <Link href={`/cotizaciones/${quote.id}/editar`}>
                <Button size="sm" variant="secondary" className="gap-1.5">
                  <Pencil className="h-4 w-4" />
                  <span>Editar</span>
                </Button>
              </Link>
            </>
          ) : null}
        </div>
      }
    >
      {detailContent}
      <ConvertQuoteModal
        quoteId={quote.id}
        open={convertOpen}
        canCreateClient={canCreateClient}
        onClose={() => setConvertOpen(false)}
      />
    </AppShell>
  );
}
