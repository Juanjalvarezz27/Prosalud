"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Ban, FileText, Wallet } from "lucide-react";
import { DocumentPdfActions } from "@/src/components/pdf/document-pdf-actions";
import { Button, EmptyState, Modal } from "@/src/components/ui";
import {
  DeliveryNoteDetailSkeleton,
  DeliveryNoteDetailView,
} from "@/src/components/delivery-notes/delivery-note-detail-view";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import { formatDateTimeVe } from "@/src/lib/dates";
import { notify } from "@/src/lib/notify";
import type { DeliveryNoteDetail } from "@/src/lib/delivery-notes/queries";
import {
  buildDeliveryNoteWhatsAppMessage,
  buildPartialForaneoWhatsAppLabel,
  resolvePublicDocUrl,
} from "@/src/lib/whatsapp/share";
import { RegisterPaymentModal } from "./register-payment-modal";

interface DeliveryNoteDetailModalProps {
  noteId: string;
  canVoid: boolean;
  canCreatePayment?: boolean;
  bcvIndicator?: BcvIndicatorData;
  backLabel?: string;
  onBack?: () => void;
  onClose: () => void;
}

type DetailState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; note: DeliveryNoteDetail };

export function DeliveryNoteDetailModal({
  noteId,
  canVoid,
  canCreatePayment = false,
  bcvIndicator,
  backLabel,
  onBack,
  onClose,
}: DeliveryNoteDetailModalProps) {
  const router = useRouter();
  const [state, setState] = React.useState<DetailState>({ status: "loading" });
  const [reloadTick, setReloadTick] = React.useState(0);
  const [detailModalOpen, setDetailModalOpen] = React.useState(true);
  const [payOpen, setPayOpen] = React.useState(false);
  const [voidOpen, setVoidOpen] = React.useState(false);
  const [voidReason, setVoidReason] = React.useState("");
  const [voiding, setVoiding] = React.useState(false);

  React.useEffect(() => {
    const controller = new AbortController();

    async function loadNote() {
      try {
        const res = await fetch(`/api/delivery-notes/${noteId}`, {
          signal: controller.signal,
        });
        const data = (await res.json().catch(() => null)) as {
          deliveryNote?: DeliveryNoteDetail;
          error?: string;
        } | null;

        if (!res.ok || !data?.deliveryNote) {
          setState({
            status: "error",
            message: data?.error ?? "No se pudo cargar el detalle de la nota.",
          });
          return;
        }

        setState({ status: "ready", note: data.deliveryNote });
      } catch {
        if (!controller.signal.aborted) {
          setState({
            status: "error",
            message: "Error de conexión al cargar la nota de entrega.",
          });
        }
      }
    }

    void loadNote();
    return () => controller.abort();
  }, [noteId, reloadTick]);

  const note = state.status === "ready" ? state.note : null;

  async function handleVoid() {
    if (!note || voiding) return;
    const trimmed = voidReason.trim();
    if (trimmed.length < 5) {
      notify.warning("Indica un motivo de al menos 5 caracteres.");
      return;
    }

    setVoiding(true);
    try {
      const res = await fetch(`/api/delivery-notes/${note.id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: trimmed }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!res.ok) {
        notify.error(data?.error ?? "No se pudo anular la nota de entrega.");
        return;
      }

      notify.success(`Nota de entrega N° ${note.noteNumber} anulada.`);
      setVoidOpen(false);
      setDetailModalOpen(false);
      router.refresh();
    } catch {
      notify.error("Error de conexión al anular la nota.");
    } finally {
      setVoiding(false);
    }
  }

  return (
    <>
      <Modal
        open={detailModalOpen}
        onClose={() => {
          if (!voidOpen && !payOpen && !voiding) setDetailModalOpen(false);
        }}
        onExitComplete={onClose}
        title={note ? `Nota N° ${note.noteNumber}` : "Detalle de nota de entrega"}
        description={
          note
            ? `Emitida el ${formatDateTimeVe(note.issuedAt)} · Por ${note.creatorName}`
            : undefined
        }
        titleIcon={<FileText className="h-5 w-5" aria-hidden="true" />}
        size="wide"
        footer={
          note ? (
            <>
              {onBack ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 sm:mr-auto"
                  onClick={onBack}
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>{backLabel ?? "Volver"}</span>
                </Button>
              ) : null}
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
              {note.status !== "VOIDED" && canCreatePayment && note.pendingRefBalance > 0 ? (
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
              {note.status !== "VOIDED" && note.status !== "PAID" && canVoid ? (
                <Button
                  size="sm"
                  variant="danger"
                  className="gap-1.5"
                  onClick={() => setVoidOpen(true)}
                >
                  <Ban className="h-4 w-4" />
                  <span>Anular nota</span>
                </Button>
              ) : null}
            </>
          ) : undefined
        }
      >
        {state.status === "loading" ? (
          <DeliveryNoteDetailSkeleton />
        ) : state.status === "error" ? (
          <EmptyState title="Nota no disponible" description={state.message} />
        ) : (
          <DeliveryNoteDetailView
            note={state.note}
            bcvIndicator={bcvIndicator}
            embedded
          />
        )}
      </Modal>

      <Modal
        open={voidOpen}
        onClose={() => {
          if (!voiding) setVoidOpen(false);
        }}
        title={`Anular Nota N° ${note?.noteNumber ?? ""}`}
        description="La nota quedará visible como anulada y su número no se reutilizará."
        titleIcon={<Ban className="h-5 w-5" aria-hidden="true" />}
        size="sm"
        footer={
          <>
            <Button
              size="sm"
              variant="outline"
              disabled={voiding}
              onClick={() => setVoidOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={voiding || voidReason.trim().length < 5}
              onClick={() => void handleVoid()}
            >
              {voiding ? "Anulando…" : "Confirmar anulación"}
            </Button>
          </>
        }
      >
        <label className="block space-y-1.5">
          <span className="block text-xs font-semibold text-[var(--ps-text)]">
            Motivo obligatorio de anulación
          </span>
          <textarea
            rows={3}
            maxLength={500}
            placeholder="Ej. Error en productos solicitados por el cliente…"
            value={voidReason}
            onChange={(e) => setVoidReason(e.target.value)}
            className="w-full rounded-lg border border-[var(--ps-border)] bg-white p-3 text-sm text-[var(--ps-text)] focus:border-[var(--ps-teal-700)] focus:outline-none"
          />
        </label>
      </Modal>

      {note && canCreatePayment && note.status !== "VOIDED" && note.pendingRefBalance > 0 ? (
        <RegisterPaymentModal
          note={note}
          open={payOpen}
          bcvIndicator={bcvIndicator}
          onClose={() => setPayOpen(false)}
          onPaid={() => {
            setReloadTick((t) => t + 1);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}
