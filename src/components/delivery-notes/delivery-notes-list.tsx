"use client";

import * as React from "react";
import { Calendar, Eye, FileText, Plus, Search, User } from "lucide-react";
import {
  Badge,
  Button,
  EmptyState,
  IconActionButton,
  Input,
  Pagination,
  Skeleton,
  SkeletonPagination,
} from "@/src/components/ui";
import { useUrlSearchFilters } from "@/src/hooks/use-url-filters";
import { formatDateVe } from "@/src/lib/dates";
import { formatNumberVe } from "@/src/lib/format";
import type {
  DeliveryNoteListItem,
  DeliveryNoteListResponse,
  DeliveryNoteStatusFilter,
} from "@/src/lib/delivery-notes/queries";
import { DeliveryNoteDetailModal } from "./delivery-note-detail-modal";
import { getDeliveryNoteStatusMeta } from "./delivery-note-detail-view";

const STATUS_TABS: Array<{ value: DeliveryNoteStatusFilter; label: string }> = [
  { value: "all", label: "Todas" },
  { value: "pending", label: "Pendientes" },
  { value: "paid", label: "Pagadas" },
  { value: "overdue", label: "Vencidas" },
  { value: "voided", label: "Anuladas" },
];

export function DeliveryNotesListSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando notas de entrega">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton className="h-12 w-56" />
        <Skeleton className="h-11 w-full sm:max-w-sm" />
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div
            key={i}
            className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-4 shadow-xs"
          >
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="mt-2 h-3.5 w-1/2" />
            <div className="mt-4 space-y-2 border-t border-[var(--ps-border)] pt-3">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-full" />
            </div>
          </div>
        ))}
      </div>
      <SkeletonPagination />
    </div>
  );
}

export interface DeliveryNotesListProps {
  data: DeliveryNoteListResponse;
  canCreateNote?: boolean;
  canVoidNote?: boolean;
  onCreateNote?: () => void;
}

export function DeliveryNotesList({
  data,
  canCreateNote = true,
  canVoidNote = false,
  onCreateNote,
}: DeliveryNotesListProps) {
  const [selectedNoteId, setSelectedNoteId] = React.useState<string | null>(null);
  const { query, setQuery, isPending, applyFilter } = useUrlSearchFilters(
    data.filters.q
  );

  const activeStatus = data.filters.status;
  const hasActiveFilters = Boolean(data.filters.q || activeStatus !== "all");

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-12 min-w-12 items-center justify-center rounded-2xl bg-[var(--ps-teal-soft)] px-2 text-lg font-bold tabular-nums text-[var(--ps-teal-700)]">
            {formatNumberVe(data.pagination.total, 0)}
          </span>
          <p className="text-sm font-semibold text-[var(--ps-text)]">
            {data.pagination.total === 1
              ? "nota de entrega encontrada"
              : "notas de entrega encontradas"}
          </p>
        </div>

        <div className="w-full sm:max-w-sm">
          <Input
            aria-label="Buscar notas por número, cliente, RIF o creador"
            placeholder="Número, cliente, RIF o creador…"
            surface="white"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
        </div>
      </div>

      {/* Filtro rápido por estado (6.5) */}
      <div className="flex flex-wrap items-center gap-2">
        {STATUS_TABS.map((tab) => {
          const active = activeStatus === tab.value;
          return (
            <Button
              key={tab.value}
              type="button"
              size="sm"
              variant={active ? "primary" : "secondary"}
              onClick={() =>
                applyFilter({ status: tab.value === "all" ? null : tab.value })
              }
            >
              {tab.label}
            </Button>
          );
        })}
      </div>

      {isPending ? (
        <DeliveryNotesListSkeleton />
      ) : data.items.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" aria-hidden="true" />}
          title="No hay notas de entrega encontradas"
          description={
            hasActiveFilters
              ? "Prueba ajustando la búsqueda o el estado."
              : "Aún no se han emitido notas de entrega en el sistema."
          }
          action={
            hasActiveFilters ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setQuery("");
                  applyFilter({ q: null, status: null });
                }}
              >
                Quitar filtros
              </Button>
            ) : canCreateNote && onCreateNote ? (
              <Button
                type="button"
                variant="primary"
                className="gap-1.5"
                onClick={onCreateNote}
              >
                <Plus className="h-4 w-4" />
                <span>Emitir primera nota</span>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data.items.map((note) => (
            <DeliveryNoteCard
              key={note.id}
              note={note}
              onOpen={() => setSelectedNoteId(note.id)}
            />
          ))}
        </div>
      )}

      <Pagination pagination={data.pagination} itemLabel="notas de entrega" />

      {selectedNoteId ? (
        <DeliveryNoteDetailModal
          key={selectedNoteId}
          noteId={selectedNoteId}
          canVoid={canVoidNote}
          onClose={() => setSelectedNoteId(null)}
        />
      ) : null}
    </div>
  );
}

function DeliveryNoteCard({
  note,
  onOpen,
}: {
  note: DeliveryNoteListItem;
  onOpen: () => void;
}) {
  const statusMeta = getDeliveryNoteStatusMeta(note.status);

  return (
    <article className="relative flex flex-col justify-between rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-4 shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--ps-green-border)] hover:shadow-md">
      <button
        type="button"
        aria-label={`Ver detalle de la Nota N° ${note.noteNumber}`}
        onClick={onOpen}
        className="absolute inset-0 z-0 cursor-pointer rounded-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ps-teal-700)]"
      />

      <div className="pointer-events-none relative z-10 flex flex-col gap-3">
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h3 className="line-clamp-1 min-w-0 flex-1 text-sm font-semibold text-[var(--ps-text)]">
              {note.clientName}
            </h3>
            <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
          </div>
          <p className="mt-0.5 text-xs font-medium tabular-nums text-[var(--ps-text-secondary)]">
            <span className="font-semibold text-[var(--ps-teal-700)]">
              N° {note.noteNumber}
            </span>{" "}
            · {note.clientRif ? `RIF · ${note.clientRif}` : "Sin RIF"} ·{" "}
            {note.itemsCount} {note.itemsCount === 1 ? "línea" : "líneas"}
          </p>
        </div>

        <div className="space-y-1.5 border-t border-[var(--ps-border)] pt-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs text-[var(--ps-text-secondary)]">
              Total Divisas ($)
            </span>
            <span className="text-sm font-bold tabular-nums text-[var(--ps-green-800)]">
              ${formatNumberVe(note.totalDivisas)}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs text-[var(--ps-text-secondary)]">
              Total Bs. / Saldo ref.
            </span>
            <span className="text-xs font-bold tabular-nums text-[var(--ps-teal-700)]">
              {formatNumberVe(note.totalBs)} Bs. · ${formatNumberVe(note.pendingRefBalance)}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[var(--ps-border)] pt-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ps-text-secondary)]">
            <span className="flex min-w-0 items-center gap-1">
              <User className="h-3.5 w-3.5 shrink-0 text-[var(--ps-teal-700)]" />
              <span className="truncate">{note.creatorName}</span>
            </span>
            <span className="flex items-center gap-1 tabular-nums">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-[var(--ps-teal-700)]" />
              <span>{formatDateVe(note.issuedAt)}</span>
            </span>
          </div>

          <div className="pointer-events-auto flex shrink-0 items-center gap-1">
            <IconActionButton
              label={`Ver detalle de Nota N° ${note.noteNumber}`}
              tooltipLabel="Ver detalle"
              tooltipPosition="top"
              onClick={onOpen}
            >
              <Eye className="h-4 w-4" />
            </IconActionButton>
          </div>
        </div>
      </div>
    </article>
  );
}
