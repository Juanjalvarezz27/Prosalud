"use client";

import * as React from "react";
import {
  Eye,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Search,
} from "lucide-react";
import {
  Button,
  EmptyState,
  IconActionButton,
  Input,
  Pagination,
  Skeleton,
  SkeletonPagination,
} from "@/src/components/ui";
import { useUrlSearchFilters } from "@/src/hooks/use-url-filters";
import { formatPhoneDisplay } from "@/src/lib/clients/normalize";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import type { ClientListItem, ClientListResponse } from "@/src/lib/clients/queries";
import { formatNumberVe } from "@/src/lib/format";
import { ClientFormModal } from "./client-form-modal";
import { ClientDetailModal } from "./client-detail-modal";

export interface ClientsListProps {
  initialData: ClientListResponse;
  canCreate: boolean;
  canManage: boolean;
  canCreatePayment?: boolean;
  bcvRate?: number | string | null;
  bcvIndicator?: BcvIndicatorData;
}

function getClientInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
}

function ClientCardsSkeleton() {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {Array.from({ length: 6 }, (_, index) => (
        <div
          key={index}
          className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-4 shadow-xs"
        >
          <div className="flex items-center gap-3">
            <Skeleton rounded="lg" className="h-10 w-10 shrink-0" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <Skeleton rounded="full" className="h-9 w-9 shrink-0" />
          </div>
          <Skeleton className="mt-4 h-3 w-2/3" />
        </div>
      ))}
    </div>
  );
}

export function ClientsListSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando clientes">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton className="h-12 w-52" />
        <Skeleton className="h-11 w-full sm:max-w-sm" />
      </div>
      <ClientCardsSkeleton />
      <SkeletonPagination />
    </div>
  );
}

// Directorio paginado de clientes con búsqueda, alta y edición (4.2, 4.3, 4.4)
export function ClientsList({
  initialData,
  canCreate,
  canManage,
  canCreatePayment,
  bcvRate,
  bcvIndicator,
}: ClientsListProps) {
  const { query, setQuery, isPending, refresh } =
    useUrlSearchFilters(initialData.filters.q);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [editingClient, setEditingClient] = React.useState<ClientListItem | null>(
    null
  );
  const [detailClientId, setDetailClientId] = React.useState<string | null>(null);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-12 min-w-12 items-center justify-center rounded-2xl bg-[var(--ps-teal-soft)] px-2 text-lg font-bold tabular-nums text-[var(--ps-teal-700)]">
            {formatNumberVe(initialData.pagination.total, 0)}
          </span>
          <div>
            <p className="text-sm font-semibold text-[var(--ps-text)]">
              {initialData.pagination.total === 1
                ? "cliente encontrado"
                : "clientes encontrados"}
            </p>
          </div>
        </div>

        <div className="w-full sm:max-w-sm">
          <Input
            aria-label="Buscar clientes por nombre, RIF o teléfono"
            placeholder="Nombre, RIF o teléfono…"
            surface="white"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
        </div>
      </div>

      {isPending ? (
        <ClientCardsSkeleton />
      ) : initialData.items.length === 0 ? (
        <EmptyState
          title="No hay clientes registrados"
          description={
            initialData.filters.q
              ? "Prueba con otro nombre, RIF o número de teléfono."
              : "Registra tu primer cliente para cotizar y emitir notas de entrega."
          }
          action={
            canCreate ? (
              <Button
                type="button"
                variant="primary"
                onClick={() => setCreateOpen(true)}
              >
                <Plus className="h-4 w-4" />
                Nuevo cliente
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {initialData.items.map((client) => (
            <article
              key={client.id}
              className="relative rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-4 shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--ps-green-border)] hover:shadow-md"
            >
              <button
                type="button"
                aria-label={`Ver detalle del cliente ${client.name}`}
                onClick={() => setDetailClientId(client.id)}
                className="absolute inset-0 z-0 cursor-pointer rounded-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ps-teal-700)]"
              />
              <div className="relative z-10 flex flex-col gap-3 pointer-events-none">
                <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)] text-sm font-semibold text-[var(--ps-green-800)]">
                  {getClientInitials(client.name)}
                </span>

                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm font-semibold leading-5 text-[var(--ps-text)]">
                    {client.name}
                  </p>
                  <p className="mt-1 text-xs font-medium tabular-nums text-[var(--ps-text-secondary)]">
                    RIF · {client.rif}
                  </p>
                </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[var(--ps-border)] pt-3">
                  <div className="min-w-0 flex-1 space-y-1 text-xs text-[var(--ps-text-secondary)]">
                    <p className="flex min-w-0 items-center gap-1.5 tabular-nums">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-[var(--ps-green-800)]" />
                      <span className="truncate">
                        {formatPhoneDisplay(client.phone) ?? "Sin teléfono"}
                      </span>
                    </p>
                    {client.address ? (
                      <p className="flex min-w-0 items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--ps-green-800)]" />
                        <span className="truncate">{client.address}</span>
                      </p>
                    ) : null}
                  </div>

                  <div className="pointer-events-auto flex shrink-0 items-center gap-1">
                    <IconActionButton
                      label={`Ver ficha de ${client.name}`}
                      tooltipLabel="Ver ficha"
                      tooltipPosition="top"
                      onClick={() => setDetailClientId(client.id)}
                    >
                      <Eye className="h-4 w-4" />
                    </IconActionButton>
                    {canManage ? (
                      <IconActionButton
                        label={`Editar a ${client.name}`}
                        tooltipLabel="Editar"
                        tooltipPosition="top"
                        onClick={() => setEditingClient(client)}
                      >
                        <Pencil className="h-4 w-4" />
                      </IconActionButton>
                    ) : null}
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Pagination pagination={initialData.pagination} itemLabel="clientes" />

      <ClientFormModal
        open={createOpen || Boolean(editingClient)}
        client={editingClient}
        onClose={() => {
          setCreateOpen(false);
          setEditingClient(null);
        }}
        onSaved={() => {
          refresh();
        }}
      />

      <ClientDetailModal
        clientId={detailClientId}
        canManage={canManage}
        canCreatePayment={canCreatePayment}
        bcvRate={bcvRate}
        bcvIndicator={bcvIndicator}
        onClose={() => setDetailClientId(null)}
        onEdit={(client) => {
          setDetailClientId(null);
          setEditingClient(client);
        }}
      />

    </div>
  );
}
