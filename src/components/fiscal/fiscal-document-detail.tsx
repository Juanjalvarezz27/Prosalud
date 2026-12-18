"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Download,
  FileText,
  History,
  Printer,
  ReceiptText,
  RotateCcw,
} from "lucide-react";
import { DeliveryNoteDetailModal } from "@/src/components/delivery-notes/delivery-note-detail-modal";
import { Badge, Button, Card, Modal, Textarea } from "@/src/components/ui";
import { formatDateTimeVe, formatDateVe } from "@/src/lib/dates";
import {
  TIPO_DOCUMENTO_LABELS,
  type ConfiguracionFiscalDto,
  type FacturaFiscalDetailDto,
} from "@/src/lib/fiscal/types";
import { formatCentsVe } from "@/src/lib/format";
import { parseDecimalToScaled } from "@/src/lib/money";
import { notify } from "@/src/lib/notify";
import { FiscalCreditNoteModal } from "./fiscal-credit-note-modal";
import { FiscalPrintSheet } from "./fiscal-print-sheet";

interface FiscalDocumentDetailProps {
  documento: FacturaFiscalDetailDto;
  config: ConfiguracionFiscalDto;
  canCreate: boolean;
  canVoid: boolean;
  onBack: () => void;
  onOpenDocument: (id: string) => void;
  onCreditNoteCreated: (created: FacturaFiscalDetailDto) => void;
  onVoided: (updated: FacturaFiscalDetailDto) => void;
}

const AUDIT_LABELS: Record<string, string> = {
  EMISION: "Factura emitida",
  ANULACION: "Documento anulado",
  IMPRESION_ORIGINAL: "Copia impresa",
  IMPRESION_COPIA: "Copia PDF descargada",
  NOTA_CREDITO: "Devolución emitida",
  NOTA_DEBITO: "Nota de débito emitida",
  CAMBIO_CONFIG: "Cambio de configuración",
};

function fmtBs(val: string): string {
  return `${formatCentsVe(parseDecimalToScaled(val, 2))} Bs.`;
}

// Vista unificada de detalle fiscal (Modo Puente Legal: Copia Digital PDF + Impresión Carta)
export function FiscalDocumentDetail({
  documento,
  config,
  canCreate,
  canVoid,
  onBack,
  onOpenDocument,
  onCreditNoteCreated,
  onVoided,
}: FiscalDocumentDetailProps) {
  const [printing, setPrinting] = React.useState(false);
  const [downloadingPdf, setDownloadingPdf] = React.useState(false);
  const [noteDetailOpen, setNoteDetailOpen] = React.useState(false);
  const [creditNoteModalOpen, setCreditNoteModalOpen] = React.useState(false);
  const [voidModalOpen, setVoidModalOpen] = React.useState(false);
  const [motivo, setMotivo] = React.useState("");
  const [voiding, setVoiding] = React.useState(false);

  const hasReduced8 = Number(documento.baseImponible8Bs) > 0;
  const hasIgtf = Number(documento.igtf3Bs) > 0;

  async function handlePrintCopy() {
    if (printing) return;
    setPrinting(true);
    try {
      const res = await fetch(`/api/fiscal/documentos/${documento.id}/pdf`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        notify.error(data?.error ?? "No se pudo preparar el PDF para imprimir.");
        return;
      }

      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);

      // Imprime directamente el PDF vectorial en un iframe oculto para coincidir 100% con la descarga
      const iframe = document.createElement("iframe");
      iframe.style.position = "fixed";
      iframe.style.right = "0";
      iframe.style.bottom = "0";
      iframe.style.width = "0";
      iframe.style.height = "0";
      iframe.style.border = "0";
      iframe.src = blobUrl;

      const cleanup = () => {
        window.setTimeout(() => {
          iframe.remove();
          URL.revokeObjectURL(blobUrl);
        }, 60_000);
      };

      iframe.onload = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          cleanup();
        } catch {
          window.open(blobUrl, "_blank", "noopener,noreferrer");
          cleanup();
        }
      };

      document.body.appendChild(iframe);
    } catch {
      notify.error("Error de conexión al preparar la impresión.");
    } finally {
      setPrinting(false);
    }
  }

  async function handleDownloadCopyPdf() {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      const res = await fetch(`/api/fiscal/documentos/${documento.id}/pdf`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        notify.error(data?.error ?? "No se pudo generar la copia PDF.");
        return;
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = blobUrl;
      anchor.download = `COPIA_${documento.tipoDocumento}_${documento.numeroDocumento}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
      notify.success("Copia PDF descargada.");
    } catch {
      notify.error("Error de conexión al descargar la copia PDF.");
    } finally {
      setDownloadingPdf(false);
    }
  }

  async function handleConfirmVoid() {
    if (motivo.trim().length < 10) {
      notify.error("El motivo de anulación debe tener al menos 10 caracteres.");
      return;
    }
    setVoiding(true);
    try {
      const res = await fetch(`/api/fiscal/documentos/${documento.id}/anular`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motivoAnulacion: motivo.trim() }),
      });
      const data = (await res.json().catch(() => null)) as {
        documento?: FacturaFiscalDetailDto;
        error?: string;
      } | null;
      if (!res.ok || !data?.documento) {
        notify.error(data?.error ?? "No se pudo anular el documento fiscal.");
        return;
      }
      notify.success(
        `${TIPO_DOCUMENTO_LABELS[documento.tipoDocumento]} ${documento.numeroDocumento} anulada.`
      );
      setVoidModalOpen(false);
      setMotivo("");
      onVoided(data.documento);
    } catch {
      notify.error("Error de conexión al anular el documento.");
    } finally {
      setVoiding(false);
    }
  }

  const activeCreditNotes = documento.documentosDerivados.filter(
    (d) => d.tipoDocumento === "NOTA_CREDITO" && d.estado === "EMITIDA"
  );
  const hasActiveReturns =
    documento.tipoDocumento === "FACTURA" && activeCreditNotes.length > 0;
  const creditedTotalCents = activeCreditNotes.reduce(
    (acc, d) => acc + parseDecimalToScaled(d.totalBs, 2),
    BigInt(0)
  );
  const originalTotalCents = parseDecimalToScaled(
    documento.totalAntesIgtfBs,
    2
  );
  const isFullyReturned =
    documento.tipoDocumento === "FACTURA" &&
    creditedTotalCents >= originalTotalCents;

  const canReturn =
    canCreate &&
    documento.tipoDocumento === "FACTURA" &&
    documento.estado === "EMITIDA" &&
    !isFullyReturned;
  const canVoidNow =
    canVoid && documento.estado === "EMITIDA" && !hasActiveReturns;

  return (
    <div className="space-y-4">
      {/* Encabezado limpio con vínculo a la Nota de Entrega en el extremo derecho */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Button variant="outline" size="sm" onClick={onBack}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Volver</span>
            </Button>
            <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-[var(--ps-radius-sm)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] text-[var(--ps-teal-700)] sm:flex">
              <ReceiptText className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-0.5">
              <h2 className="text-base font-bold text-[var(--ps-text)] ps-tabular">
                {TIPO_DOCUMENTO_LABELS[documento.tipoDocumento]} N°{" "}
                {documento.numeroDocumento}
              </h2>
              <p className="text-xs text-[var(--ps-text-secondary)] ps-tabular">
                Control {documento.numeroControl} ·{" "}
                {formatDateTimeVe(documento.fechaEmision)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={documento.estado === "EMITIDA" ? "success" : "danger"}
            >
              {documento.estado === "EMITIDA" ? "Emitida" : "Anulada"}
            </Badge>
            {documento.notaEntregaId && documento.notaEntregaNumero ? (
              <button
                type="button"
                onClick={() => setNoteDetailOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/70 px-3 py-1.5 text-xs font-semibold text-[var(--ps-teal-800)] transition hover:bg-[var(--ps-teal-soft)]"
              >
                <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Nota de Entrega N° {documento.notaEntregaNumero}</span>
              </button>
            ) : null}
            {(canReturn || canVoidNow) && (
              <>
                <span
                  className="hidden h-5 w-px bg-[var(--ps-border)] sm:inline-block"
                  aria-hidden="true"
                />
                {canReturn && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setCreditNoteModalOpen(true)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Devolución</span>
                  </Button>
                )}
                {canVoidNow && (
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={() => setVoidModalOpen(true)}
                  >
                    <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Anular</span>
                  </Button>
                )}
              </>
            )}
          </div>
        </div>

        {documento.estado === "ANULADA" && (
          <div className="mt-3 flex items-start gap-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-danger-border)] bg-[var(--ps-danger-bg)] p-3 text-xs text-[var(--ps-danger-text)]">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">
                Documento anulado el{" "}
                {documento.anuladaEn
                  ? formatDateTimeVe(documento.anuladaEn)
                  : "—"}{" "}
                por {documento.anuladaPorNombre ?? "Administrador"}
              </p>
              <p className="mt-0.5">Motivo: {documento.motivoAnulacion}</p>
            </div>
          </div>
        )}
      </Card>

      {/* Fila superior: 2 tarjetas limpias (Desglose Tributario y Actividad registrada) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="flex flex-col justify-between space-y-2 border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/30 p-4 text-xs ps-tabular">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--ps-teal-800)]">
            Desglose Tributario
          </h3>
          <div className="flex-1 space-y-1.5 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white p-3">
            <div className="flex justify-between text-[var(--ps-text-secondary)]">
              <span>Monto Exento (E)</span>
              <span>{fmtBs(documento.subtotalExentoBs)}</span>
            </div>
            <div className="flex justify-between text-[var(--ps-text-secondary)]">
              <span>Base Imponible (16%)</span>
              <span>{fmtBs(documento.baseImponible16Bs)}</span>
            </div>
            <div className="flex justify-between text-[var(--ps-text-secondary)]">
              <span>IVA (16%)</span>
              <span>{fmtBs(documento.iva16Bs)}</span>
            </div>
            {hasReduced8 && (
              <>
                <div className="flex justify-between text-[var(--ps-text-secondary)]">
                  <span>Base Imponible (8%)</span>
                  <span>{fmtBs(documento.baseImponible8Bs)}</span>
                </div>
                <div className="flex justify-between text-[var(--ps-text-secondary)]">
                  <span>IVA (8%)</span>
                  <span>{fmtBs(documento.iva8Bs)}</span>
                </div>
              </>
            )}
            {hasIgtf && (
              <>
                <div className="flex justify-between text-[var(--ps-text-secondary)]">
                  <span>Base IGTF (3%)</span>
                  <span>{fmtBs(documento.baseIgtfBs)}</span>
                </div>
                <div className="flex justify-between text-[var(--ps-text-secondary)]">
                  <span>IGTF (3%)</span>
                  <span>{fmtBs(documento.igtf3Bs)}</span>
                </div>
              </>
            )}
            <div className="flex items-baseline justify-between border-t border-[var(--ps-border)] pt-2">
              <span className="font-bold text-[var(--ps-text)]">
                TOTAL A PAGAR
              </span>
              <span className="text-base font-bold text-[var(--ps-teal-800)]">
                {fmtBs(documento.totalBs)}
              </span>
            </div>
            <p className="text-right text-[11px] text-[var(--ps-text-secondary)]">
              Equiv. BCV: USD{" "}
              {formatCentsVe(parseDecimalToScaled(documento.totalRefUsdBcv, 2))}{" "}
              ({formatDateVe(documento.fechaTasaBcv)})
            </p>
          </div>
        </Card>

        <Card className="flex flex-col space-y-2.5 p-4">
          <div className="flex items-center gap-2">
            <History
              className="h-4 w-4 text-[var(--ps-teal-700)]"
              aria-hidden="true"
            />
            <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--ps-text-secondary)]">
              Actividad registrada
            </h3>
          </div>
          <div className="max-h-40 flex-1 space-y-2 overflow-y-auto pr-0.5">
            {documento.auditorias.map((aud) => (
              <div
                key={aud.id}
                className="rounded-[var(--ps-radius-sm)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] px-3 py-2 text-xs"
              >
                <p className="font-semibold text-[var(--ps-text)]">
                  {AUDIT_LABELS[aud.accion] ?? aud.accion}
                </p>
                <p className="text-[11px] text-[var(--ps-text-secondary)] ps-tabular">
                  {aud.usuarioNombre} · {formatDateTimeVe(aud.createdAt)}
                </p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Vista previa completa del documento con switcher Factura / Devoluciones y acciones PDF/Impresión */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ps-border)] bg-white px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            {documento.documentosDerivados.length > 0 ||
            (documento.facturaAfectadaId && documento.facturaAfectadaNumero) ? (
              <div className="flex flex-wrap items-center gap-1 rounded-[var(--ps-radius-md)] bg-[var(--ps-inset)] p-1">
                {documento.facturaAfectadaId &&
                documento.facturaAfectadaNumero ? (
                  <button
                    type="button"
                    onClick={() => onOpenDocument(documento.facturaAfectadaId!)}
                    className="rounded-[var(--ps-radius-sm)] px-3 py-1.5 text-xs font-semibold text-[var(--ps-text-secondary)] transition hover:bg-white hover:text-[var(--ps-teal-800)] ps-tabular"
                  >
                    Factura N° {documento.facturaAfectadaNumero}
                  </button>
                ) : (
                  <span className="rounded-[var(--ps-radius-sm)] bg-[var(--ps-teal-700)] px-3 py-1.5 text-xs font-semibold text-white shadow-xs ps-tabular">
                    Factura N° {documento.numeroDocumento}
                  </span>
                )}
                {documento.documentosDerivados.map((deriv) => {
                  const isCurrent = deriv.id === documento.id;
                  return isCurrent ? (
                    <span
                      key={deriv.id}
                      className="inline-flex items-center gap-1.5 rounded-[var(--ps-radius-sm)] bg-[var(--ps-teal-700)] px-3 py-1.5 text-xs font-semibold text-white shadow-xs ps-tabular"
                    >
                      <span>Devolución N° {deriv.numeroDocumento}</span>
                      {deriv.estado === "ANULADA" && (
                        <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] text-white">
                          Anulada
                        </span>
                      )}
                    </span>
                  ) : (
                    <button
                      key={deriv.id}
                      type="button"
                      onClick={() => onOpenDocument(deriv.id)}
                      className="inline-flex items-center gap-1.5 rounded-[var(--ps-radius-sm)] px-3 py-1.5 text-xs font-semibold text-[var(--ps-text-secondary)] transition hover:bg-white hover:text-[var(--ps-teal-800)] ps-tabular"
                    >
                      <span>Devolución N° {deriv.numeroDocumento}</span>
                      {deriv.estado === "ANULADA" && (
                        <span className="rounded bg-[var(--ps-danger-bg)] px-1.5 py-0.5 text-[10px] text-[var(--ps-danger-text)]">
                          Anulada
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <span className="text-xs font-bold uppercase tracking-wide text-[var(--ps-text-secondary)]">
                Copia Digital del Documento
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              loading={downloadingPdf}
              loadingText="Generando PDF…"
              onClick={() => void handleDownloadCopyPdf()}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Descargar Copia PDF</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              loading={printing}
              loadingText="Preparando…"
              className="border-[var(--ps-teal-border)] text-[var(--ps-teal-800)] hover:bg-[var(--ps-teal-soft)]/50"
              onClick={() => void handlePrintCopy()}
            >
              <Printer
                className="h-4 w-4 text-[var(--ps-teal-700)]"
                aria-hidden="true"
              />
              <span>Imprimir Copia</span>
            </Button>
          </div>
        </div>
        <div className="bg-[var(--ps-inset)]/70 p-4 sm:p-6">
          <FiscalPrintSheet documento={documento} isPreview />
        </div>
      </Card>

      {/* Modal reutilizado de detalle de Nota de Entrega en modo consulta (sin salir de Facturación) */}
      {noteDetailOpen && documento.notaEntregaId && (
        <DeliveryNoteDetailModal
          noteId={documento.notaEntregaId}
          canVoid={false}
          canCreatePayment={false}
          onClose={() => setNoteDetailOpen(false)}
        />
      )}

      {/* Modal guiado para registrar devolución (Nota de Crédito) */}
      {canReturn && (
        <FiscalCreditNoteModal
          key={`${documento.id}-${config.proximoNumeroNotaCredito}-${config.proximoNumeroControl}-${creditNoteModalOpen ? "open" : "closed"}`}
          open={creditNoteModalOpen}
          onClose={() => setCreditNoteModalOpen(false)}
          factura={documento}
          config={config}
          onCreated={(created) => onCreditNoteCreated(created)}
        />
      )}

      {/* Modal de anulación obligatoria con motivo */}
      <Modal
        open={voidModalOpen}
        onClose={() => {
          if (!voiding) setVoidModalOpen(false);
        }}
        title="Anular documento fiscal"
        description="Esta acción es irreversible. El correlativo y el N° de Control se conservan en el Libro de Ventas con montos en 0,00 Bs."
        size="md"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={voiding}
              onClick={() => setVoidModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={voiding}
              loadingText="Anulando…"
              disabled={motivo.trim().length < 10}
              onClick={() => void handleConfirmVoid()}
            >
              Confirmar anulación
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-[var(--ps-radius-sm)] border border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)] p-3 text-xs text-[var(--ps-warn-text)]">
            Se anulará{" "}
            <strong>
              {TIPO_DOCUMENTO_LABELS[documento.tipoDocumento]} N°{" "}
              {documento.numeroDocumento}
            </strong>{" "}
            (Control <strong>{documento.numeroControl}</strong>). Si proviene de
            una Nota de Entrega, dicha nota quedará disponible para refacturarse
            con un nuevo correlativo.
          </div>
          <Textarea
            label="Motivo de anulación (obligatorio, mínimo 10 caracteres)"
            placeholder="Ej. Error al transcribir en el talonario físico autorizado"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            rows={3}
          />
        </div>
      </Modal>
    </div>
  );
}
