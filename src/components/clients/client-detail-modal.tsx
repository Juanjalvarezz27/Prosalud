"use client";

import * as React from "react";
import { ArrowLeft, UserRound } from "lucide-react";
import { Button, Modal, Skeleton } from "@/src/components/ui";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import type { ClientDetailItem } from "@/src/lib/clients/queries";
import type { ClientAccountSummary } from "@/src/lib/payments/queries";
import { DeliveryNoteDetailModal } from "@/src/components/delivery-notes/delivery-note-detail-modal";
import { ClientDetailView } from "./client-detail-view";

interface ClientDetailModalProps {
  clientId: string | null;
  canManage: boolean;
  canCreatePayment?: boolean;
  bcvRate?: number | string | null;
  bcvIndicator?: BcvIndicatorData;
  backLabel?: string;
  onBack?: () => void;
  onClose: () => void;
  onEdit: (client: ClientDetailItem) => void;
}

type ClientFetchState =
  | {
      requestKey: string;
      status: "ready";
      client: ClientDetailItem;
      accountSummary?: ClientAccountSummary;
    }
  | { requestKey: string; status: "error"; error: string };

export function ClientDetailModal({
  clientId,
  canManage,
  canCreatePayment,
  bcvRate,
  bcvIndicator,
  backLabel,
  onBack,
  onClose,
  onEdit,
}: ClientDetailModalProps) {
  const [reloadToken, setReloadToken] = React.useState(0);
  const [selectedNoteId, setSelectedNoteId] = React.useState<string | null>(null);
  const [fetchState, setFetchState] = React.useState<ClientFetchState | null>(null);
  const currentKey = clientId ? `${clientId}:${reloadToken}` : "";

  React.useEffect(() => {
    if (!clientId) return;
    const controller = new AbortController();
    const key = `${clientId}:${reloadToken}`;

    fetch(`/api/clients/${clientId}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as {
          client?: ClientDetailItem;
          accountSummary?: ClientAccountSummary;
          error?: string;
        } | null;
        if (controller.signal.aborted) return;
        if (!res.ok || !data?.client) {
          setFetchState({
            requestKey: key,
            status: "error",
            error: data?.error ?? "No se pudo cargar el detalle del cliente.",
          });
          return;
        }
        setFetchState({
          requestKey: key,
          status: "ready",
          client: data.client,
          accountSummary: data.accountSummary,
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFetchState({
            requestKey: key,
            status: "error",
            error: "Error de conexión al cargar el detalle del cliente.",
          });
        }
      });

    return () => {
      controller.abort();
    };
  }, [clientId, reloadToken]);

  const activeReady =
    fetchState && fetchState.requestKey === currentKey && fetchState.status === "ready"
      ? fetchState
      : null;
  const activeError =
    fetchState && fetchState.requestKey === currentKey && fetchState.status === "error"
      ? fetchState.error
      : null;

  return (
    <>
      <Modal
        open={Boolean(clientId) && !selectedNoteId}
        onClose={() => {
          setSelectedNoteId(null);
          onClose();
        }}
      title={activeReady?.client.name ?? "Ficha del cliente"}
      description={
        activeReady
          ? `Ficha del cliente · ${activeReady.client.rif}`
          : "Cargando ficha del cliente"
      }
      titleIcon={<UserRound className="h-5 w-5" aria-hidden="true" />}
      size="2xl"
      footer={
        onBack ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <Button type="button" size="sm" variant="outline" onClick={onBack}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{backLabel ?? "Volver"}</span>
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={onClose}>
              Cerrar
            </Button>
          </div>
        ) : undefined
      }
    >
      {activeError ? (
        <div className="space-y-3">
          <p className="text-sm font-medium text-[var(--ps-danger-text)]">
            {activeError}
          </p>
          <button
            type="button"
            className="ps-pressable rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white px-3 py-2 text-sm font-medium"
            onClick={() => setReloadToken((value) => value + 1)}
          >
            Reintentar
          </button>
        </div>
      ) : activeReady ? (
        <ClientDetailView
          client={activeReady.client}
          accountSummary={activeReady.accountSummary}
          bcvRate={bcvRate}
          bcvIndicator={bcvIndicator}
          canManage={canManage}
          canCreatePayment={canCreatePayment}
          inModal
          onEditFromModal={onEdit}
          onOpenNote={(noteId) => setSelectedNoteId(noteId)}
        />
      ) : (
        <div className="space-y-4" aria-busy="true" aria-label="Cargando cliente">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      )}
      </Modal>

      {selectedNoteId ? (
        <DeliveryNoteDetailModal
          key={selectedNoteId}
          noteId={selectedNoteId}
          canVoid={canManage}
          canCreatePayment={Boolean(canCreatePayment)}
          bcvIndicator={bcvIndicator}
          backLabel="Volver al cliente"
          onBack={() => {
            setSelectedNoteId(null);
            setReloadToken((value) => value + 1);
          }}
          onClose={() => {
            setSelectedNoteId(null);
            onClose();
          }}
        />
      ) : null}
    </>
  );
}
