"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, FileCheck2, FileText, Pencil, Trash2 } from "lucide-react";
import { DocumentPdfActions } from "@/src/components/pdf/document-pdf-actions";
import { Button, ConfirmDialog, EmptyState, Modal } from "@/src/components/ui";
import {
  QuoteDetailSkeleton,
  QuoteDetailView,
} from "@/src/components/quotes/quote-detail-view";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import { formatDateTimeVe } from "@/src/lib/dates";
import { notify } from "@/src/lib/notify";
import type { QuoteBuilderPrefill } from "@/src/lib/quotes/prefill";
import type { QuoteDetail } from "@/src/lib/quotes/queries";
import {
  buildQuoteWhatsAppMessage,
  resolvePublicDocUrl,
} from "@/src/lib/whatsapp/share";
import { ConvertQuotePanel } from "./convert-quote-modal";
import { QuoteBuilder, QuoteBuilderSkeleton } from "./quote-builder";

interface QuoteDetailModalProps {
  quoteId: string;
  canEdit: boolean;
  canDelete?: boolean;
  canCreateClient?: boolean;
  bcvIndicator?: BcvIndicatorData;
  onClose: () => void;
}

type QuoteDetailState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; quote: QuoteDetail };

export function QuoteDetailModal({
  quoteId,
  canEdit,
  canDelete = false,
  canCreateClient = true,
  bcvIndicator,
  onClose,
}: QuoteDetailModalProps) {
  const router = useRouter();
  const [state, setState] = React.useState<QuoteDetailState>({
    status: "loading",
  });
  const [reloadTick, setReloadTick] = React.useState(0);
  const [detailModalOpen, setDetailModalOpen] = React.useState(true);
  const [nextRoute, setNextRoute] = React.useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  const [subView, setSubView] = React.useState<"detail" | "edit" | "convert">(
    "detail"
  );
  const [loadingPrefill, setLoadingPrefill] = React.useState(false);
  const [prefill, setPrefill] = React.useState<QuoteBuilderPrefill | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();

    async function loadQuote() {
      try {
        const response = await fetch(`/api/quotes/${quoteId}`, {
          signal: controller.signal,
        });
        const data = (await response.json().catch(() => null)) as {
          quote?: QuoteDetail;
          error?: string;
        } | null;

        if (!response.ok || !data?.quote) {
          setState({
            status: "error",
            message: data?.error ?? "No se pudo cargar el detalle de la cotización.",
          });
          return;
        }

        setState({ status: "ready", quote: data.quote });
      } catch {
        if (!controller.signal.aborted) {
          setState({
            status: "error",
            message: "Error de conexión al cargar la cotización.",
          });
        }
      }
    }

    void loadQuote();
    return () => controller.abort();
  }, [quoteId, reloadTick]);

  const quote = state.status === "ready" ? state.quote : null;

  async function handleStartEdit() {
    if (!quote || !bcvIndicator || loadingPrefill) return;
    setSubView("edit");
    setLoadingPrefill(true);
    setPrefill(null);

    try {
      const response = await fetch(`/api/quotes/${quote.id}?prefill=1`);
      const data = (await response.json().catch(() => null)) as {
        prefill?: QuoteBuilderPrefill;
        error?: string;
      } | null;

      if (!response.ok || !data?.prefill) {
        notify.error(data?.error ?? "No se pudo preparar la edición.");
        setSubView("detail");
        return;
      }

      setPrefill(data.prefill);
    } catch {
      notify.error("Error de conexión al preparar la edición.");
      setSubView("detail");
    } finally {
      setLoadingPrefill(false);
    }
  }

  async function handleDelete() {
    if (!quote || deleting) return;
    setDeleting(true);

    try {
      const response = await fetch(`/api/quotes/${quote.id}`, {
        method: "DELETE",
      });
      const data = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!response.ok) {
        notify.error(data?.error ?? "No se pudo eliminar la cotización.");
        return;
      }

      notify.success(`Cotización ${quote.quoteNumber} eliminada.`);
      setDeleteConfirmOpen(false);
      setDetailModalOpen(false);
      router.refresh();
    } catch {
      notify.error("Error de conexión al eliminar la cotización.");
    } finally {
      setDeleting(false);
    }
  }

  const modalTitle =
    subView === "edit" && quote
      ? `Editar ${quote.quoteNumber}`
      : subView === "convert" && quote
        ? `Convertir ${quote.quoteNumber} en Nota de Entrega`
        : quote
          ? quote.quoteNumber
          : "Detalle de cotización";

  const modalDescription =
    subView === "edit"
      ? "Actualiza productos, descuentos o cliente mientras no esté convertida."
      : subView === "convert"
        ? "Confirma el cliente formal, verifica los montos a la tasa vigente y emite la nota (plazo 10 días)."
        : quote
          ? `Emitida el ${formatDateTimeVe(quote.createdAt)} · Por ${quote.creatorName}`
          : undefined;

  return (
    <>
      <Modal
        open={detailModalOpen}
        onClose={() => {
          if (deleteConfirmOpen || deleting) return;
          if (subView !== "detail") {
            setSubView("detail");
            setPrefill(null);
            return;
          }
          setDetailModalOpen(false);
        }}
        onExitComplete={() => {
          onClose();
          if (nextRoute) router.push(nextRoute);
        }}
        title={modalTitle}
        description={modalDescription}
        titleIcon={
          subView === "convert" ? (
            <FileCheck2 className="h-5 w-5" aria-hidden="true" />
          ) : (
            <FileText className="h-5 w-5" aria-hidden="true" />
          )
        }
        size={subView === "convert" ? "xl" : "wide"}
        footer={
          subView === "edit" ? (
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={() => {
                setSubView("detail");
                setPrefill(null);
              }}
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Volver al detalle</span>
            </Button>
          ) : subView === "detail" && quote ? (
            <>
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
                      bcvRate: quote.bcvRate,
                      createdAt: quote.createdAt,
                      isConverted: quote.isConverted,
                      publicUrl: resolvePublicDocUrl(quote.publicSharePath),
                    }),
                }}
              />
              {!quote.isConverted && canEdit ? (
                <>
                  <Button
                    size="sm"
                    variant="primary"
                    className="gap-1.5"
                    onClick={() => setSubView("convert")}
                  >
                    <FileCheck2 className="h-4 w-4" />
                    <span>Convertir en nota</span>
                  </Button>
                  {bcvIndicator ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5"
                      onClick={() => void handleStartEdit()}
                    >
                      <Pencil className="h-4 w-4" />
                      <span>Editar</span>
                    </Button>
                  ) : (
                    <Link href={`/cotizaciones/${quote.id}/editar`}>
                      <Button size="sm" variant="outline" className="gap-1.5">
                        <Pencil className="h-4 w-4" />
                        <span>Editar</span>
                      </Button>
                    </Link>
                  )}
                </>
              ) : null}
              {!quote.isConverted && canDelete ? (
                <Button
                  size="sm"
                  variant="danger"
                  className="gap-1.5"
                  onClick={() => setDeleteConfirmOpen(true)}
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Eliminar</span>
                </Button>
              ) : null}
            </>
          ) : undefined
        }
      >
        {subView === "convert" && quote ? (
          <ConvertQuotePanel
            quoteId={quote.id}
            active
            canCreateClient={canCreateClient}
            onCancel={() => setSubView("detail")}
            onConverted={(noteId) => {
              setNextRoute(`/notas?noteId=${noteId}`);
              setDetailModalOpen(false);
            }}
          />
        ) : subView === "edit" ? (
          loadingPrefill || !prefill || !bcvIndicator ? (
            <QuoteBuilderSkeleton />
          ) : (
            <QuoteBuilder
              mode="edit"
              inModal
              quoteId={prefill.sourceQuote.id}
              quoteNumber={prefill.sourceQuote.quoteNumber}
              initialClient={prefill.initialClient}
              initialQuickClientName={prefill.initialQuickClientName}
              initialLines={prefill.initialLines}
              initialGlobalDiscount={prefill.initialGlobalDiscount}
              duplicateWarning={prefill.warning}
              canCreateClient={canCreateClient}
              bcvIndicator={bcvIndicator}
              onSaved={() => {
                setSubView("detail");
                setPrefill(null);
                setState({ status: "loading" });
                setReloadTick((t) => t + 1);
              }}
            />
          )
        ) : state.status === "loading" ? (
          <QuoteDetailSkeleton />
        ) : state.status === "error" ? (
          <EmptyState title="Cotización no disponible" description={state.message} />
        ) : (
          <QuoteDetailView
            quote={state.quote}
            canEdit={canEdit}
            canCreateClient={canCreateClient}
            embedded
          />
        )}
      </Modal>

      <ConfirmDialog
        open={deleteConfirmOpen}
        onClose={() => {
          if (!deleting) setDeleteConfirmOpen(false);
        }}
        onConfirm={() => void handleDelete()}
        title="Eliminar cotización"
        description={
          quote
            ? `¿Eliminar la cotización ${quote.quoteNumber} de ${quote.clientName}? Se eliminarán sus líneas y esta acción no se puede deshacer.`
            : ""
        }
        confirmLabel="Eliminar"
        loading={deleting}
        confirmationPhrase="ELIMINAR"
      />
    </>
  );
}
