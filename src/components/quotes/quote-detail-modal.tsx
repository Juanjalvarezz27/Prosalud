"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, Pencil, Trash2 } from "lucide-react";
import { Button, ConfirmDialog, EmptyState, Modal } from "@/src/components/ui";
import {
  QuoteDetailSkeleton,
  QuoteDetailView,
} from "@/src/components/quotes/quote-detail-view";
import { formatDateTimeVe } from "@/src/lib/dates";
import { notify } from "@/src/lib/notify";
import type { QuoteDetail } from "@/src/lib/quotes/queries";

interface QuoteDetailModalProps {
  quoteId: string;
  canEdit: boolean;
  canDelete?: boolean;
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
  onClose,
}: QuoteDetailModalProps) {
  const router = useRouter();
  const [state, setState] = React.useState<QuoteDetailState>({
    status: "loading",
  });
  const [deleteConfirmOpen, setDeleteConfirmOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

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
  }, [quoteId]);

  const quote = state.status === "ready" ? state.quote : null;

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
      onClose();
      router.refresh();
    } catch {
      notify.error("Error de conexión al eliminar la cotización.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <Modal
        open
        onClose={() => {
          if (!deleteConfirmOpen && !deleting) onClose();
        }}
        title={quote ? quote.quoteNumber : "Detalle de cotización"}
        description={
          quote
            ? `Emitida el ${formatDateTimeVe(quote.createdAt)} · Por ${quote.creatorName}`
            : undefined
        }
        titleIcon={<FileText className="h-5 w-5" aria-hidden="true" />}
        size="wide"
        footer={
          quote && !quote.isConverted && (canEdit || canDelete) ? (
            <>
              {canEdit ? (
                <Link href={`/cotizaciones/${quote.id}/editar`}>
                  <Button size="sm" variant="primary" className="gap-1.5">
                    <Pencil className="h-4 w-4" />
                    <span>Editar</span>
                  </Button>
                </Link>
              ) : null}
              {canDelete ? (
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
        {state.status === "loading" ? (
          <QuoteDetailSkeleton />
        ) : state.status === "error" ? (
          <EmptyState title="Cotización no disponible" description={state.message} />
        ) : (
          <QuoteDetailView quote={state.quote} canEdit={canEdit} embedded />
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
