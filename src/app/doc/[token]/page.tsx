import * as React from "react";
import type { Metadata } from "next";
import { AlertTriangle, ExternalLink, FileDown, FileText } from "lucide-react";
import { DesktopPdfFrame } from "@/src/components/pdf/desktop-pdf-frame";
import { Badge, Skeleton } from "@/src/components/ui";
import { getCompanySettings } from "@/src/lib/company/service";
import { getDeliveryNoteStatusMeta } from "@/src/lib/delivery-notes/status";
import {
  addCaracasDays,
  formatCaracasIsoDate,
  formatDateVe,
  getCaracasDayStartUtc,
  QUOTE_VALIDITY_DAYS,
} from "@/src/lib/dates";
import {
  getDeliveryNoteDetail,
  getDeliveryNoteDetailByNumber,
} from "@/src/lib/delivery-notes/queries";
import { formatNumberVe } from "@/src/lib/format";
import {
  centsToNumber,
  convertRefCentsToBsCents,
  parseCents,
  parseRate,
} from "@/src/lib/money";
import {
  getQuoteDetail,
  getQuoteDetailByNumber,
} from "@/src/lib/quotes/queries";
import { verifyPublicDocToken } from "@/src/lib/whatsapp/public-doc-token";

export const metadata: Metadata = {
  title: "Documento · ProSalud",
  robots: { index: false, follow: false },
};

function PublicDocSkeleton() {
  return (
    <main className="ps-canvas min-h-screen w-full px-4 py-5 sm:px-6 lg:px-8">
      <div
        className="w-full space-y-5"
        aria-busy="true"
        aria-label="Cargando documento"
      >
        <div className="ps-layer-1 flex items-center justify-between gap-4 rounded-[var(--ps-radius-xl)] p-5">
          <div className="flex items-center gap-3">
            <Skeleton rounded="md" className="h-10 w-24" />
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-3 w-28" />
            </div>
          </div>
          <Skeleton rounded="full" className="h-7 w-24" />
        </div>
        <div className="ps-layer-1 space-y-5 rounded-[var(--ps-radius-xl)] p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-7 w-40" />
              <Skeleton className="h-4 w-52" />
            </div>
            <div className="flex gap-2">
              <Skeleton rounded="full" className="h-11 w-28" />
              <Skeleton rounded="full" className="h-11 w-36" />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Skeleton rounded="lg" className="h-24 w-full" />
            <Skeleton rounded="lg" className="h-24 w-full" />
            <Skeleton rounded="lg" className="h-24 w-full" />
          </div>
        </div>
      </div>
    </main>
  );
}

interface PublicDocPageProps {
  params: Promise<{ token: string }>;
}

function UnavailableDocView({
  companyName,
  companyRif,
  message,
}: {
  companyName: string;
  companyRif: string;
  message: string;
}) {
  return (
    <main className="ps-canvas min-h-screen px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-xl space-y-5">
        <div className="ps-layer-1 rounded-[var(--ps-radius-xl)] p-6 text-center shadow-[var(--ps-shadow-2)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--ps-warn-bg)] text-[var(--ps-warn-text)]">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-lg font-bold text-[var(--ps-text)]">
            Documento no disponible
          </h1>
          <p className="mt-2 text-sm text-[var(--ps-text-secondary)]">{message}</p>
          <p className="mt-4 text-xs text-[var(--ps-text-secondary)]">
            {companyName} · RIF {companyRif}
          </p>
        </div>
      </div>
    </main>
  );
}

// Vista pública intermedia para que clientes abran y descarguen su PDF desde WhatsApp (iPhone, Android y escritorio)
async function PublicDocContent({ params }: PublicDocPageProps) {
  const { token } = await params;
  const [payload, company] = await Promise.all([
    Promise.resolve(verifyPublicDocToken(token)),
    getCompanySettings(),
  ]);
  const logoSrc = company.logoDataUrl ? "/api/company/logo" : "/logo.png";

  if (!payload) {
    return (
      <UnavailableDocView
        companyName={company.businessName}
        companyRif={company.rif}
        message="Este enlace es inválido o ha expirado. Solicita un nuevo enlace a ProSalud."
      />
    );
  }

  const pdfInlineUrl = `/api/public/doc/${encodeURIComponent(token)}/pdf`;
  const pdfDownloadUrl = `${pdfInlineUrl}?download=1`;

  if (payload.kind === "quote") {
    const quote =
      payload.version === 2
        ? await getQuoteDetailByNumber(payload.docNumber)
        : await getQuoteDetail(payload.id);
    if (!quote) {
      return (
        <UnavailableDocView
          companyName={company.businessName}
          companyRif={company.rif}
          message="Esta cotización ya superó su vigencia de 7 días o fue eliminada."
        />
      );
    }

    const validUntilCal = addCaracasDays(
      formatCaracasIsoDate(quote.createdAt),
      QUOTE_VALIDITY_DAYS
    );
    const validUntilIso = `${validUntilCal.year}-${String(validUntilCal.month).padStart(2, "0")}-${String(validUntilCal.day).padStart(2, "0")}`;

    return (
      <main className="ps-canvas min-h-screen w-full px-4 py-5 sm:px-6 lg:px-8">
        <div className="w-full space-y-5">
          <header className="ps-layer-1 flex flex-wrap items-center justify-between gap-4 rounded-[var(--ps-radius-xl)] p-5 shadow-[var(--ps-shadow-1)]">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={logoSrc}
                alt={company.businessName}
                className="h-10 w-auto object-contain"
              />
              <div>
                <p className="text-sm font-bold text-[var(--ps-text)]">
                  {company.businessName}
                </p>
                <p className="text-xs text-[var(--ps-text-secondary)]">
                  RIF {company.rif}
                </p>
              </div>
            </div>
            <Badge variant={quote.isConverted ? "neutral" : quote.validity.badgeVariant}>
              {quote.isConverted ? "Convertida" : quote.validity.label}
            </Badge>
          </header>

          <section className="ps-layer-1 space-y-5 rounded-[var(--ps-radius-xl)] p-5 shadow-[var(--ps-shadow-1)] sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--ps-teal-700)]">
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  <span>Cotización</span>
                </div>
                <h1 className="mt-1 text-2xl font-bold text-[var(--ps-text)] tabular-nums">
                  {quote.quoteNumber}
                </h1>
                <p className="mt-1 text-sm font-medium text-[var(--ps-text-secondary)]">
                  {quote.clientName}
                  {quote.clientRif ? ` · RIF ${quote.clientRif}` : ""}
                </p>
              </div>

              <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
                <a
                  href={pdfInlineUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ps-pressable inline-flex min-h-10.5 items-center justify-center gap-2 rounded-[var(--ps-radius-md)] bg-[var(--ps-teal-700)] px-4 text-sm font-semibold text-white shadow-sm hover:bg-[var(--ps-teal-800)] sm:min-h-11 sm:px-5"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  <span>Ver PDF</span>
                </a>
                <a
                  href={pdfDownloadUrl}
                  download={`${quote.quoteNumber}.pdf`}
                  className="ps-pressable inline-flex min-h-10.5 items-center justify-center gap-2 rounded-[var(--ps-radius-md)] bg-[var(--ps-green-700)] px-4 text-sm font-semibold text-white shadow-sm hover:bg-[var(--ps-green-800)] sm:min-h-11 sm:px-5"
                >
                  <FileDown className="h-4 w-4" aria-hidden="true" />
                  <span>Descargar PDF</span>
                </a>
              </div>
            </div>

            {(() => {
              const foraneoItems = quote.items.filter(
                (i) => i.totalRefForaneo != null
              );
              let partialForaneoBs: number | null = null;
              if (
                quote.totalBsForaneo == null &&
                foraneoItems.length > 0 &&
                quote.bcvRate > 0
              ) {
                const refCents = foraneoItems.reduce(
                  (acc, i) => acc + parseCents(i.totalRefForaneo!.toFixed(2)),
                  0n
                );
                partialForaneoBs = centsToNumber(
                  convertRefCentsToBsCents(refCents, parseRate(quote.bcvRate))
                );
              }
              const showForaneo =
                quote.totalBsForaneo != null || partialForaneoBs !== null;

              return (
                <div
                  className={`grid grid-cols-1 gap-3 tabular-nums ${
                    showForaneo ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"
                  }`}
                >
                  <div className="ps-inset rounded-2xl p-4">
                    <p className="text-xs text-[var(--ps-text-secondary)]">
                      Total en efectivo $
                    </p>
                    <p className="mt-1 text-xl font-bold text-[var(--ps-green-800)]">
                      ${formatNumberVe(quote.totalDivisas)}
                    </p>
                  </div>
                  <div className="ps-inset rounded-2xl p-4">
                    <p className="text-xs text-[var(--ps-text-secondary)]">
                      Total en Bolívares
                    </p>
                    <p className="mt-1 text-xl font-bold text-[var(--ps-teal-700)]">
                      {formatNumberVe(quote.totalBs)} Bs.
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--ps-text-secondary)]">
                      Tasa BCV {formatNumberVe(quote.bcvRate, 2)} Bs/$
                    </p>
                  </div>
                  {showForaneo ? (
                    <div className="ps-inset rounded-2xl p-4">
                      <p className="text-xs text-[var(--ps-text-secondary)]">
                        {quote.totalBsForaneo != null
                          ? "Total Bs. Foráneo"
                          : `Bs. Foráneo (${foraneoItems.length}/${quote.items.length})`}
                      </p>
                      <p className="mt-1 text-xl font-bold text-indigo-700">
                        {formatNumberVe(
                          quote.totalBsForaneo ?? partialForaneoBs ?? 0
                        )}{" "}
                        Bs.
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-[var(--ps-text-secondary)]">
                        {quote.totalBsForaneo != null
                          ? `Tasa BCV ${formatNumberVe(quote.bcvRate, 2)} Bs/$`
                          : `Solo ${foraneoItems[0].description}${foraneoItems.length > 1 ? ` (+${foraneoItems.length - 1})` : ""}`}
                      </p>
                    </div>
                  ) : null}
                  <div className="ps-inset rounded-2xl p-4">
                    <p className="text-xs text-[var(--ps-text-secondary)]">Vigencia</p>
                    <p className="mt-1 text-sm font-semibold text-[var(--ps-text)]">
                      {quote.isConverted
                        ? `Convertida en Nota N° ${quote.convertedToNoteNumber ?? ""}`
                        : `Válida hasta el ${formatDateVe(getCaracasDayStartUtc(validUntilIso))}`}
                    </p>
                  </div>
                </div>
              );
            })()}

            <DesktopPdfFrame
              src={pdfInlineUrl}
              title={`Cotización ${quote.quoteNumber}`}
            />
          </section>
        </div>
      </main>
    );
  }

  const note =
    payload.version === 2
      ? await getDeliveryNoteDetailByNumber(payload.docNumber)
      : await getDeliveryNoteDetail(payload.id);
  if (!note) {
    return (
      <UnavailableDocView
        companyName={company.businessName}
        companyRif={company.rif}
        message="Esta nota de entrega no se encuentra disponible."
      />
    );
  }

  const statusMeta = getDeliveryNoteStatusMeta(note.status);

  return (
    <main className="ps-canvas min-h-screen w-full px-4 py-5 sm:px-6 lg:px-8">
      <div className="w-full space-y-5">
        <header className="ps-layer-1 flex flex-wrap items-center justify-between gap-4 rounded-[var(--ps-radius-xl)] p-5 shadow-[var(--ps-shadow-1)]">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={logoSrc}
              alt={company.businessName}
              className="h-10 w-auto object-contain"
            />
            <div>
              <p className="text-sm font-bold text-[var(--ps-text)]">
                {company.businessName}
              </p>
              <p className="text-xs text-[var(--ps-text-secondary)]">
                RIF {company.rif}
              </p>
            </div>
          </div>
          <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
        </header>

        <section className="ps-layer-1 space-y-5 rounded-[var(--ps-radius-xl)] p-5 shadow-[var(--ps-shadow-1)] sm:p-6">
          {note.status === "VOIDED" ? (
            <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-danger-border)] bg-[var(--ps-danger-bg)] px-4 py-3 text-sm font-medium text-[var(--ps-danger-text)]">
              Esta nota de entrega fue anulada. El PDF incluye la marca diagonal ANULADA.
            </div>
          ) : null}

          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--ps-teal-700)]">
                <FileText className="h-4 w-4" aria-hidden="true" />
                <span>Nota de Entrega</span>
              </div>
              <h1 className="mt-1 text-2xl font-bold text-[var(--ps-text)] tabular-nums">
                Nota N° {note.noteNumber}
              </h1>
              <p className="mt-1 text-sm font-medium text-[var(--ps-text-secondary)]">
                {note.clientName}
                {note.clientRif ? ` · RIF ${note.clientRif}` : ""}
              </p>
            </div>

            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
              <a
                href={pdfInlineUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ps-pressable inline-flex min-h-10.5 items-center justify-center gap-2 rounded-[var(--ps-radius-md)] bg-[var(--ps-teal-700)] px-4 text-sm font-semibold text-white shadow-sm hover:bg-[var(--ps-teal-800)] sm:min-h-11 sm:px-5"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                <span>Ver PDF</span>
              </a>
              <a
                href={pdfDownloadUrl}
                download={`Nota-${note.noteNumber}.pdf`}
                className="ps-pressable inline-flex min-h-10.5 items-center justify-center gap-2 rounded-[var(--ps-radius-md)] bg-[var(--ps-green-700)] px-4 text-sm font-semibold text-white shadow-sm hover:bg-[var(--ps-green-800)] sm:min-h-11 sm:px-5"
              >
                <FileDown className="h-4 w-4" aria-hidden="true" />
                <span>Descargar PDF</span>
              </a>
            </div>
          </div>

          {(() => {
            if (note.status === "PAID" && note.paidBreakdown) {
              const showCash = note.paidBreakdown.totalCashUsd > 0;
              const showBs = note.paidBreakdown.totalBs > 0;
              const paidCardsCount = (showCash ? 1 : 0) + (showBs ? 1 : 0) + 1;

              return (
                <div
                  className={`grid grid-cols-1 gap-3 tabular-nums ${
                    paidCardsCount >= 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"
                  }`}
                >
                  {showCash ? (
                    <div className="ps-inset rounded-2xl p-4">
                      <p className="text-xs text-[var(--ps-text-secondary)]">
                        Total cancelado en Efectivo $
                      </p>
                      <p className="mt-1 text-xl font-bold text-[var(--ps-green-800)]">
                        ${formatNumberVe(note.paidBreakdown.totalCashUsd)}
                      </p>
                    </div>
                  ) : null}
                  {showBs ? (
                    <div className="ps-inset rounded-2xl p-4">
                      <p className="text-xs text-[var(--ps-text-secondary)]">
                        Total cancelado en Bolívares
                      </p>
                      <p className="mt-1 text-xl font-bold text-[var(--ps-teal-700)]">
                        {formatNumberVe(note.paidBreakdown.totalBs)} Bs.
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--ps-text-secondary)]">
                        Tasa BCV pago {formatNumberVe(note.bcvRate, 2)} Bs/$
                      </p>
                    </div>
                  ) : null}
                  <div className="ps-inset rounded-2xl p-4">
                    <p className="text-xs text-[var(--ps-text-secondary)]">Estado</p>
                    <p className="mt-1 text-sm font-semibold text-[var(--ps-green-800)]">
                      {statusMeta.label} · Saldo pendiente $0,00
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--ps-text-secondary)]">
                      Emitida el {formatDateVe(note.issuedAt)}
                    </p>
                  </div>
                </div>
              );
            }

            const foraneoItems = note.items.filter((i) => i.totalRefForaneo != null);
            let partialForaneoBs: number | null = null;
            if (
              note.totalBsForaneo == null &&
              foraneoItems.length > 0 &&
              note.bcvRate > 0
            ) {
              const refCents = foraneoItems.reduce(
                (acc, i) => acc + parseCents(i.totalRefForaneo!.toFixed(2)),
                0n
              );
              partialForaneoBs = centsToNumber(
                convertRefCentsToBsCents(refCents, parseRate(note.bcvRate))
              );
            }
            const showForaneoTotal =
              note.totalBsForaneo != null || partialForaneoBs !== null;
            const totalCards = 3 + (showForaneoTotal ? 1 : 0);

            return (
              <div
                className={`grid grid-cols-1 gap-3 tabular-nums ${
                  totalCards >= 4 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"
                }`}
              >
                <div className="ps-inset rounded-2xl p-4">
                  <p className="text-xs text-[var(--ps-text-secondary)]">
                    Total en efectivo $
                  </p>
                  <p className="mt-1 text-xl font-bold text-[var(--ps-green-800)]">
                    ${formatNumberVe(note.totalDivisas)}
                  </p>
                </div>
                <div className="ps-inset rounded-2xl p-4">
                  <p className="text-xs text-[var(--ps-text-secondary)]">
                    Total en Bolívares
                  </p>
                  <p className="mt-1 text-xl font-bold text-[var(--ps-teal-700)]">
                    {formatNumberVe(note.totalBs)} Bs.
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--ps-text-secondary)]">
                    Tasa BCV {formatNumberVe(note.bcvRate, 2)} Bs/$
                  </p>
                </div>
                {showForaneoTotal ? (
                  <div className="ps-inset rounded-2xl p-4">
                    <p className="text-xs text-[var(--ps-text-secondary)]">
                      {note.totalBsForaneo != null
                        ? "Total Bs. Foráneo"
                        : `Bs. Foráneo (${foraneoItems.length}/${note.items.length})`}
                    </p>
                    <p className="mt-1 text-xl font-bold text-indigo-700">
                      {formatNumberVe(
                        note.totalBsForaneo ?? partialForaneoBs ?? 0
                      )}{" "}
                      Bs.
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-[var(--ps-text-secondary)]">
                      {note.totalBsForaneo != null
                        ? `Tasa BCV ${formatNumberVe(note.bcvRate, 2)} Bs/$`
                        : `Solo ${foraneoItems[0].description}${foraneoItems.length > 1 ? ` (+${foraneoItems.length - 1})` : ""}`}
                    </p>
                  </div>
                ) : null}
                <div className="ps-inset rounded-2xl p-4">
                  <p className="text-xs text-[var(--ps-text-secondary)]">
                    {note.pendingRefBalance > 0 && note.status !== "VOIDED"
                      ? "Saldo pendiente"
                      : "Estado"}
                  </p>
                  {note.pendingRefBalance > 0 && note.status !== "VOIDED" ? (
                    <>
                      <p className="mt-1 text-sm font-bold text-[var(--ps-warn-text)]">
                        ${formatNumberVe(note.pendingDivisas)} efec. $ o $
                        {formatNumberVe(note.pendingRefBalance)} ref.
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--ps-text-secondary)]">
                        Vence el {formatDateVe(getCaracasDayStartUtc(note.dueDate))}
                      </p>
                    </>
                  ) : (
                    <p className="mt-1 text-sm font-semibold text-[var(--ps-text)]">
                      {statusMeta.label} · Emitida el {formatDateVe(note.issuedAt)}
                    </p>
                  )}
                </div>
              </div>
            );
          })()}

          <DesktopPdfFrame
            src={pdfInlineUrl}
            title={`Nota de Entrega N° ${note.noteNumber}`}
          />
        </section>
      </div>
    </main>
  );
}

export default function PublicDocPage({ params }: PublicDocPageProps) {
  return (
    <React.Suspense fallback={<PublicDocSkeleton />}>
      <PublicDocContent params={params} />
    </React.Suspense>
  );
}
