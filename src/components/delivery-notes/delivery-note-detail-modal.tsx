"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Ban, FileText } from "lucide-react";
import { Button, EmptyState, Modal } from "@/src/components/ui";
import {
  DeliveryNoteDetailSkeleton,
  DeliveryNoteDetailView,
} from "@/src/components/delivery-notes/delivery-note-detail-view";
import { formatDateTimeVe } from "@/src/lib/dates";
import { notify } from "@/src/lib/notify";
import type { DeliveryNoteDetail } from "@/src/lib/delivery-notes/queries";

interface DeliveryNoteDetailModalProps {
  noteId: string;
  canVoid: boolean;
  onClose: () => void;
}

type DetailState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; note: DeliveryNoteDetail };

export function DeliveryNoteDetailModal({
  noteId,
  canVoid,
  onClose,
}: DeliveryNoteDetailModalProps) {
  const router = useRouter();
  const [state, setState] = React.useState<DetailState>({ status: "loading" });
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
  }, [noteId]);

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
      onClose();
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
        open
        onClose={() => {
          if (!voidOpen && !voiding) onClose();
        }}
        title={note ? `Nota N° ${note.noteNumber}` : "Detalle de nota de entrega"}
        description={
          note
            ? `Emitida el ${formatDateTimeVe(note.issuedAt)} · Por ${note.creatorName}`
            : undefined
        }
        titleIcon={<FileText className="h-5 w-5" aria-hidden="true" />}
        size="wide"
        footer={
          note && canVoid && note.status !== "VOIDED" ? (
            <Button
              size="sm"
              variant="danger"
              className="gap-1.5"
              onClick={() => setVoidOpen(true)}
            >
              <Ban className="h-4 w-4" />
              <span>Anular nota</span>
            </Button>
          ) : undefined
        }
      >
        {state.status === "loading" ? (
          <DeliveryNoteDetailSkeleton />
        ) : state.status === "error" ? (
          <EmptyState title="Nota no disponible" description={state.message} />
        ) : (
          <DeliveryNoteDetailView note={state.note} embedded />
        )}
      </Modal>

      <Modal
        open={voidOpen}
        onClose={() => {
          if (!voiding) setVoidOpen(false);
        }}
        title={`Anular Nota N° ${note?.noteNumber ?? ""}`}
        description="La nota quedará visible como anulada y su número no se reutilizará (R11)."
        titleIcon={<Ban className="h-5 w-5" aria-hidden="true" />}
        size="sm"
        footer={
          <>
            <Button
              size="sm"
              variant="secondary"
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
    </>
  );
}
