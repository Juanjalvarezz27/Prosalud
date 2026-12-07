"use client";

import * as React from "react";
import { ExternalLink, FileDown, FileText, MessageCircle, Printer } from "lucide-react";
import { Badge, Button, Modal, Skeleton } from "@/src/components/ui";
import { WhatsAppPhoneModal } from "@/src/components/whatsapp/whatsapp-phone-modal";
import { notify } from "@/src/lib/notify";
import {
  downloadPdfFromUrl,
  fetchPdfBlobCached,
  openPdfPreview,
  prefetchPdfBlob,
  triggerPdfBlobDownload,
} from "@/src/lib/pdf/client-download";
import {
  resolveWhatsAppPhone,
  sharePdfViaWhatsApp,
  type WhatsAppDocumentShareConfig,
} from "@/src/lib/whatsapp/share";

export interface DocumentPdfActionsProps {
  title: string;
  filename: string;
  pdfUrl: string;
  cacheKey?: string;
  isVoided?: boolean;
  successMessage?: string;
  whatsappShare?: WhatsAppDocumentShareConfig;
}

type PreviewResult =
  | { status: "ready"; key: string; blob: Blob; objectUrl: string }
  | { status: "error"; key: string; message: string };

function PdfPreviewSkeleton() {
  return (
    <div
      className="space-y-4 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white p-5 sm:p-6"
      aria-busy="true"
      aria-label="Preparando documento PDF"
    >
      <div className="flex items-start justify-between gap-4 border-b border-[var(--ps-border)] pb-4">
        <Skeleton rounded="md" className="h-11 w-36" />
        <div className="space-y-1.5 text-right">
          <Skeleton className="ml-auto h-3.5 w-44" />
          <Skeleton className="ml-auto h-3 w-32" />
          <Skeleton className="ml-auto h-3 w-48" />
        </div>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-7 w-32" />
          <Skeleton className="h-3 w-36" />
        </div>
        <div className="space-y-1.5">
          <Skeleton className="ml-auto h-3 w-36" />
          <Skeleton className="ml-auto h-3 w-40" />
          <Skeleton className="ml-auto h-3 w-28" />
        </div>
      </div>

      <Skeleton rounded="md" className="h-16 w-full" />
      <div className="space-y-2">
        <Skeleton rounded="sm" className="h-8 w-full" />
        <Skeleton rounded="sm" className="h-9 w-full" />
        <Skeleton rounded="sm" className="h-9 w-full" />
      </div>
      <div className="ml-auto w-56 space-y-2 pt-2">
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-full" />
      </div>
    </div>
  );
}

// Acciones de descarga, impresión y vista previa con skeleton y precalentamiento (8.4)
export function DocumentPdfActions({
  title,
  filename,
  pdfUrl,
  cacheKey,
  isVoided = false,
  successMessage,
  whatsappShare,
}: DocumentPdfActionsProps) {
  const [downloading, setDownloading] = React.useState(false);
  const [sharingWhatsApp, setSharingWhatsApp] = React.useState(false);
  const [phoneModalOpen, setPhoneModalOpen] = React.useState(false);
  const [phoneOverride, setPhoneOverride] = React.useState<{
    key: string;
    phone: string;
  } | null>(null);
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [reloadTick, setReloadTick] = React.useState(0);
  const [previewResult, setPreviewResult] = React.useState<PreviewResult | null>(null);
  const iframeRef = React.useRef<HTMLIFrameElement | null>(null);

  const phoneScopeKey = `${pdfUrl}::${whatsappShare?.clientPhone ?? ""}`;
  const scopedPhoneOverride =
    phoneOverride?.key === phoneScopeKey ? phoneOverride.phone : null;

  const activeRequestKey = `${pdfUrl}::${cacheKey ?? ""}::${reloadTick}`;

  // Precalienta el PDF en segundo plano al abrir el detalle para que descarga/impresión sea inmediata
  React.useEffect(() => {
    prefetchPdfBlob(pdfUrl, cacheKey);
  }, [pdfUrl, cacheKey]);

  React.useEffect(() => {
    if (!previewOpen) return;
    let cancelled = false;
    let createdUrl: string | null = null;

    fetchPdfBlobCached(pdfUrl, cacheKey)
      .then((blob) => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setPreviewResult({
          status: "ready",
          key: activeRequestKey,
          blob,
          objectUrl: createdUrl,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setPreviewResult({
          status: "error",
          key: activeRequestKey,
          message:
            err instanceof Error && err.message
              ? err.message
              : "No se pudo preparar la vista previa del PDF.",
        });
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [previewOpen, pdfUrl, cacheKey, activeRequestKey]);

  async function handleDownload() {
    if (downloading) return;
    setDownloading(true);
    try {
      await downloadPdfFromUrl({
        url: `${pdfUrl}${pdfUrl.includes("?") ? "&" : "?"}download=1`,
        filename,
        cacheKey,
        successMessage: successMessage ?? `PDF ${filename} descargado.`,
      });
    } finally {
      setDownloading(false);
    }
  }

  function handlePrint() {
    if (previewResult?.status === "ready") {
      try {
        const win = iframeRef.current?.contentWindow;
        if (win) {
          win.focus();
          win.print();
          return;
        }
      } catch {
        // Fallback para navegadores móviles donde el iframe PDF no expone print()
      }
      openPdfPreview(previewResult.objectUrl);
      return;
    }
    openPdfPreview(pdfUrl);
  }

  async function handleWhatsAppClick(explicitPhone?: string) {
    if (!whatsappShare || sharingWhatsApp) return;
    const candidatePhone =
      explicitPhone ?? scopedPhoneOverride ?? whatsappShare.clientPhone;
    const validPhone = resolveWhatsAppPhone(candidatePhone);
    if (!validPhone) {
      notify.warning(
        "El cliente no tiene un teléfono WhatsApp válido. Escríbelo para continuar."
      );
      setPhoneModalOpen(true);
      return;
    }

    setSharingWhatsApp(true);
    try {
      await sharePdfViaWhatsApp({
        pdfUrl,
        cacheKey,
        filename,
        phone: validPhone,
        message: whatsappShare.message,
        shareTitle: whatsappShare.shareTitle ?? title,
        publicSharePath: whatsappShare.publicSharePath,
      });
    } finally {
      setSharingWhatsApp(false);
    }
  }

  const isLoadingPreview =
    previewOpen && (!previewResult || previewResult.key !== activeRequestKey);

  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        className="gap-1.5"
        onClick={() => setPreviewOpen(true)}
      >
        <Printer className="h-4 w-4" aria-hidden="true" />
        <span>Ver / Imprimir</span>
      </Button>
      <Button
        size="sm"
        variant="secondary"
        className="gap-1.5"
        disabled={downloading}
        onClick={() => void handleDownload()}
      >
        {downloading ? (
          <Skeleton className="h-3.5 w-24" />
        ) : (
          <>
            <FileDown className="h-4 w-4" aria-hidden="true" />
            <span>Descargar PDF</span>
          </>
        )}
      </Button>
      {whatsappShare ? (
        <Button
          size="sm"
          variant="whatsapp"
          className="gap-1.5"
          disabled={sharingWhatsApp}
          onClick={() => void handleWhatsAppClick()}
        >
          {sharingWhatsApp ? (
            <Skeleton className="h-3.5 w-20" />
          ) : (
            <>
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              <span>WhatsApp</span>
            </>
          )}
        </Button>
      ) : null}

      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        onExitComplete={() => setPreviewResult(null)}
        title={title}
        description="Vista previa en tamaño Carta lista para descargar o imprimir."
        titleIcon={<FileText className="h-5 w-5" aria-hidden="true" />}
        size="xl"
        footer={
          <>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setPreviewOpen(false)}
            >
              Cerrar
            </Button>
            {previewResult?.status === "ready" ? (
              <>
                {whatsappShare ? (
                  <Button
                    size="sm"
                    variant="whatsapp"
                    className="gap-1.5"
                    disabled={sharingWhatsApp}
                    onClick={() => void handleWhatsAppClick()}
                  >
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    <span>WhatsApp</span>
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="secondary"
                  className="gap-1.5"
                  onClick={() => {
                    triggerPdfBlobDownload(previewResult.blob, filename);
                    notify.success(successMessage ?? `PDF ${filename} descargado.`);
                  }}
                >
                  <FileDown className="h-4 w-4" aria-hidden="true" />
                  <span>Descargar PDF</span>
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  className="gap-1.5"
                  onClick={handlePrint}
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  <span>Imprimir</span>
                </Button>
              </>
            ) : null}
          </>
        }
      >
        {isVoided ? (
          <div className="mb-3 flex items-center justify-between rounded-[var(--ps-radius-sm)] border border-[var(--ps-danger-border)] bg-[var(--ps-danger-bg)] px-3.5 py-2 text-xs text-[var(--ps-danger-text)]">
            <span>Este documento fue anulado e incluye la marca diagonal ANULADA.</span>
            <Badge variant="danger">ANULADA</Badge>
          </div>
        ) : null}

        {isLoadingPreview ? (
          <PdfPreviewSkeleton />
        ) : previewResult?.status === "error" ? (
          <div className="space-y-3">
            <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-danger-border)] bg-[var(--ps-danger-bg)] px-4 py-3 text-sm text-[var(--ps-danger-text)]">
              {previewResult.message}
            </div>
            <div className="flex justify-end">
              <Button
                size="sm"
                variant="primary"
                onClick={() => setReloadTick((t) => t + 1)}
              >
                Reintentar
              </Button>
            </div>
          </div>
        ) : previewResult?.status === "ready" ? (
          <>
            {/* Visor embebido en escritorio */}
            <iframe
              ref={iframeRef}
              src={previewResult.objectUrl}
              title={title}
              className="hidden h-[68vh] w-full rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white sm:block"
            />
            {/* Tarjeta directa para navegadores móviles que abren PDF en visor nativo */}
            <div className="ps-inset space-y-3 rounded-[var(--ps-radius-md)] p-4 sm:hidden">
              <p className="text-sm font-semibold text-[var(--ps-text)]">
                Documento listo ({filename})
              </p>
              <p className="text-xs text-[var(--ps-text-secondary)]">
                Ábrelo en el visor de tu teléfono para imprimir o descárgalo directamente.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  className="gap-1.5"
                  onClick={() => openPdfPreview(previewResult.objectUrl)}
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  <span>Abrir PDF</span>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="gap-1.5"
                  onClick={() => {
                    triggerPdfBlobDownload(previewResult.blob, filename);
                    notify.success(successMessage ?? `PDF ${filename} descargado.`);
                  }}
                >
                  <FileDown className="h-4 w-4" aria-hidden="true" />
                  <span>Descargar</span>
                </Button>
              </div>
            </div>
          </>
        ) : null}
      </Modal>
      {whatsappShare ? (
        <WhatsAppPhoneModal
          open={phoneModalOpen}
          clientName={whatsappShare.clientName}
          initialPhone={scopedPhoneOverride ?? whatsappShare.clientPhone}
          onClose={() => setPhoneModalOpen(false)}
          onConfirm={async (normalizedPhone) => {
            setPhoneOverride({ key: phoneScopeKey, phone: normalizedPhone });
            await handleWhatsAppClick(normalizedPhone);
          }}
        />
      ) : null}
    </>
  );
}
