"use client";

import * as React from "react";
import { UserRound } from "lucide-react";
import { Modal, Skeleton } from "@/src/components/ui";
import type { ClientDetailItem } from "@/src/lib/clients/queries";
import { ClientDetailView } from "./client-detail-view";

interface ClientDetailModalProps {
  clientId: string | null;
  canManage: boolean;
  onClose: () => void;
  onEdit: (client: ClientDetailItem) => void;
}

export function ClientDetailModal({
  clientId,
  canManage,
  onClose,
  onEdit,
}: ClientDetailModalProps) {
  const [client, setClient] = React.useState<ClientDetailItem | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadToken, setReloadToken] = React.useState(0);

  React.useEffect(() => {
    if (!clientId) return;
    let cancelled = false;

    fetch(`/api/clients/${clientId}`)
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | { client?: ClientDetailItem; error?: string }
          | null;
        if (cancelled) return;
        if (!res.ok || !data?.client) {
          setError(data?.error ?? "No se pudo cargar el detalle del cliente.");
          return;
        }
        setClient(data.client);
      })
      .catch(() => {
        if (!cancelled) {
          setError("Error de conexión al cargar el detalle del cliente.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [clientId, reloadToken]);

  return (
    <Modal
      open={Boolean(clientId)}
      onClose={onClose}
      title={client?.name ?? "Detalle de cliente"}
      description={client ? `Ficha del cliente · ${client.rif}` : "Cargando ficha"}
      titleIcon={<UserRound className="h-5 w-5" aria-hidden="true" />}
      size="2xl"
    >
      {error ? (
        <div className="space-y-3">
          <p className="text-sm font-medium text-[var(--ps-danger-text)]">
            {error}
          </p>
          <button
            type="button"
            className="ps-pressable rounded-full border border-[var(--ps-border)] bg-white px-3 py-2 text-sm font-medium"
            onClick={() => setReloadToken((value) => value + 1)}
          >
            Reintentar
          </button>
        </div>
      ) : client && client.id === clientId ? (
        <ClientDetailView
          client={client}
          canManage={canManage}
          inModal
          onEditFromModal={onEdit}
        />
      ) : (
        <div className="space-y-4" aria-busy="true" aria-label="Cargando cliente">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      )}
    </Modal>
  );
}
