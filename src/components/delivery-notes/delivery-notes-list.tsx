"use client";

import * as React from "react";
import { Calendar, Eye, FileDown, FileText, Plus, Search, User } from "lucide-react";
import {
  Badge,
  Button,
  DualBalanceInline,
  EmptyState,
  IconActionButton,
  Input,
  Pagination,
  Select,
  Skeleton,
  SkeletonPagination,
} from "@/src/components/ui";
import { useUrlSearchFilters } from "@/src/hooks/use-url-filters";
import { formatDateVe } from "@/src/lib/dates";
import { formatNumberVe } from "@/src/lib/format";
import { downloadPdfFromUrl } from "@/src/lib/pdf/client-download";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import type {
  DeliveryNoteListItem,
  DeliveryNoteListResponse,
  DeliveryNoteStatusFilter,
} from "@/src/lib/delivery-notes/queries";
import { DeliveryNoteDetailModal } from "./delivery-note-detail-modal";
import { getDeliveryNoteStatusMeta } from "./delivery-note-detail-view";

const STATUS_TABS: Array<{ value: DeliveryNoteStatusFilter; label: string }> = [
  { value: "open", label: "Por cobrar (pendientes y vencidas)" },
  { value: "overdue", label: "Solo vencidas" },
  { value: "pending", label: "Al día (por vencer)" },
  { value: "paid", label: "Pagadas" },
  { value: "voided", label: "Anuladas" },
  { value: "all", label: "Todas" },
];

export function DeliveryNotesListSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando notas de entrega">
      <div>
        <Skeleton className="h-12 w-56" />
      </div>
      <div className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-3 sm:p-4">
        <div className="grid gap-3 md:grid-cols-2">
          <Skeleton rounded="lg" className="h-11 w-full" />
          <Skeleton rounded="lg" className="h-11 w-full" />
        </div>
        <Skeleton className="ml-auto mt-3 h-3 w-24" />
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
  selectedNoteId?: string | null;
  onSelectNoteId?: (noteId: string | null) => void;
  canCreateNote?: boolean;
  canVoidNote?: boolean;
  canCreatePayment?: boolean;
  bcvIndicator?: BcvIndicatorData;
  onCreateNote?: () => void;
}

export function DeliveryNotesList({
  data,
  selectedNoteId: controlledSelectedNoteId,
  onSelectNoteId,
  canCreateNote = true,
  canVoidNote = false,
  canCreatePayment = false,
  bcvIndicator,
  onCreateNote,
}: DeliveryNotesListProps) {
  const [internalSelectedNoteId, setInternalSelectedNoteId] = React.useState<
    string | null
  >(null);
  const selectedNoteId =
    controlledSelectedNoteId !== undefined
      ? controlledSelectedNoteId
      : internalSelectedNoteId;
  const setSelectedNoteId = onSelectNoteId ?? setInternalSelectedNoteId;
  const { query, setQuery, isPending, applyFilter } = useUrlSearchFilters(
    data.filters.q
  );

  const activeStatus = data.filters.status;
  const activeDate = data.filters.date ?? "";
  const hasActiveFilters = Boolean(
    data.filters.q || activeStatus !== "open" || activeDate
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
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
      </div>

      <section
        aria-label="Filtros de notas de entrega"
        className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-3 shadow-xs sm:p-4"
      >
        <div className="grid gap-3 md:grid-cols-[minmax(0,2.5fr)_minmax(0,1.4fr)_minmax(0,1.4fr)]">
          <Input
            label="Buscar nota de entrega"
            aria-label="Buscar notas por número, cliente, RIF o creador"
            placeholder="Número, cliente, RIF o creador…"
            surface="white"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
          <Select
            label="Filtrar por estado"
            value={activeStatus}
            onChange={(event) => {
              const status =
                STATUS_TABS.find((option) => option.value === event.target.value)
                  ?.value ?? "open";
              applyFilter({ status: status === "open" ? null : status });
            }}
            options={STATUS_TABS}
          />
          <Input
            type="date"
            label="Filtrar por fecha"
            aria-label="Filtrar notas de entrega por fecha de emisión"
            surface="white"
            value={activeDate}
            onChange={(e) => applyFilter({ date: e.target.value || null })}
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            {hasActiveFilters ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setQuery("");
                  applyFilter({ q: null, status: null, date: null });
                }}
              >
                Limpiar filtros
              </Button>
            ) : null}
          </div>
          <p className="text-xs text-[var(--ps-text-secondary)]">
            {formatNumberVe(data.pagination.total, 0)}{" "}
            {data.pagination.total === 1 ? "resultado" : "resultados"}
          </p>
        </div>
      </section>

      {isPending ? (
        <DeliveryNotesListSkeleton />
      ) : data.items.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" aria-hidden="true" />}
          title="No hay notas de entrega encontradas"
          description={
            hasActiveFilters
              ? "Prueba ajustando la búsqueda o el estado."
              : "No hay notas de entrega pendientes en este momento. Cambia el filtro a «Todas» para ver el historial."
          }
          action={
            hasActiveFilters ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setQuery("");
                  applyFilter({ q: null, status: null, date: null });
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
              bcvRate={bcvIndicator?.hasRate ? bcvIndicator.value : null}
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
          canCreatePayment={canCreatePayment}
          bcvIndicator={bcvIndicator}
          onClose={() => setSelectedNoteId(null)}
        />
      ) : null}
    </div>
  );
}

function DeliveryNoteCard({
  note,
  bcvRate,
  onOpen,
}: {
  note: DeliveryNoteListItem;
  bcvRate?: string | null;
  onOpen: () => void;
}) {
  const [downloadingPdf, setDownloadingPdf] = React.useState(false);

  async function handleDownloadPdf() {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      await downloadPdfFromUrl({
        url: `/api/delivery-notes/${note.id}/pdf?download=1`,
        filename: `Nota-${note.noteNumber}.pdf`,
        successMessage: `PDF de Nota N° ${note.noteNumber} descargado.`,
      });
    } finally {
      setDownloadingPdf(false);
    }
  }

  const statusMeta = getDeliveryNoteStatusMeta(note.status);
  const hasPartialPayment =
    note.status !== "PAID" &&
    note.status !== "VOIDED" &&
    note.pendingRefBalance > 0 &&
    note.pendingRefBalance < note.totalRef;

  return (
    <article className="relative flex flex-col justify-between rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-5 shadow-[var(--ps-shadow-1)] transition hover:-translate-y-0.5 hover:border-[var(--ps-green-border)] hover:shadow-[var(--ps-shadow-2)]">
      <button
        type="button"
        aria-label={`Ver detalle de la Nota N° ${note.noteNumber}`}
        onClick={onOpen}
        className="absolute inset-0 z-0 cursor-pointer rounded-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ps-teal-700)]"
      />

      <div className="pointer-events-none relative z-10 flex flex-col gap-3.5">
        <div className="min-w-0 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span
              title={`Nota N° ${note.noteNumber}`}
              className="inline-flex h-9 min-w-9 items-center justify-center rounded-full bg-[var(--ps-teal-soft)] px-2.5 text-sm font-bold tabular-nums text-[var(--ps-teal-700)]"
            >
              {note.noteNumber}
            </span>
            <div className="flex items-center gap-1.5">
              <Badge
                variant={note.paymentTerm === "CONTADO" ? "success" : "neutral"}
                hideDefaultIcon
              >
                {note.paymentTerm === "CONTADO" ? "Contado" : "Crédito"}
              </Badge>
              <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
            </div>
          </div>
          <h3 className="mt-3 line-clamp-2 text-[17px] font-bold leading-5 text-[var(--ps-text)]">
            {note.clientName}
          </h3>
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs font-medium text-[var(--ps-text-secondary)]">
            <span className="tabular-nums">
              {note.clientRif ? `RIF ${note.clientRif}` : "Sin RIF"}
            </span>
            <span aria-hidden="true" className="h-1 w-1 rounded-full bg-[var(--ps-border)]" />
            <span className="tabular-nums">
              {note.itemsCount} {note.itemsCount === 1 ? "producto" : "productos"}
            </span>
          </div>
        </div>

        <div className="space-y-2 rounded-[var(--ps-radius-md)] bg-[var(--ps-surface-subtle)] p-3">
          {note.status === "PAID" && note.paidBreakdown ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[var(--ps-green-800)]">
                  {note.paidBreakdown.mode === "CASH_USD"
                    ? "Pagado en Efectivo $"
                    : note.paidBreakdown.mode === "BS"
                      ? "Pagado en Bolívares"
                      : "Pago mixto ($ + Bs.)"}
                </span>
                {note.paidBreakdown.usedForaneo ? (
                  <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                    Foráneo
                  </span>
                ) : null}
              </div>
              {note.paidBreakdown.totalCashUsd > 0 ? (
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs text-[var(--ps-text-secondary)]">
                    Efectivo ($)
                  </span>
                  <span className="text-sm font-bold tabular-nums text-[var(--ps-green-800)]">
                    ${formatNumberVe(note.paidBreakdown.totalCashUsd)}
                  </span>
                </div>
              ) : null}
              {note.paidBreakdown.totalBs > 0 ? (
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs text-[var(--ps-text-secondary)]">
                    Bolívares (Bs.)
                  </span>
                  <span className="text-sm font-bold tabular-nums text-[var(--ps-teal-700)]">
                    {formatNumberVe(note.paidBreakdown.totalBs)} Bs.
                  </span>
                </div>
              ) : null}
            </>
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-[var(--ps-text-secondary)]">
                  Total Dólares ($)
                </span>
                <span className="text-sm font-bold tabular-nums text-[var(--ps-green-800)]">
                  ${formatNumberVe(note.totalDivisas)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-[var(--ps-text-secondary)]">
                  Total Bolívares (Bs.)
                </span>
                <span className="text-sm font-bold tabular-nums text-[var(--ps-teal-700)]">
                  {formatNumberVe(note.totalBs)} Bs.
                </span>
              </div>
              {hasPartialPayment ? (
                <div className="space-y-1 border-t border-[var(--ps-border)] pt-2">
                  <span className="block text-[11px] font-medium text-[var(--ps-warn-text)]">
                    Saldo pendiente (uno u otro)
                  </span>
                  <DualBalanceInline
                    className="text-xs"
                    divisas={note.pendingDivisas}
                    refAmount={note.pendingRefBalance}
                    bcvRate={bcvRate}
                  />
                </div>
              ) : null}
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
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
              label={`Descargar PDF de Nota N° ${note.noteNumber}`}
              tooltipLabel={downloadingPdf ? "Preparando PDF…" : "Descargar PDF"}
              tooltipPosition="top"
              disabled={downloadingPdf}
              onClick={() => void handleDownloadPdf()}
            >
              <FileDown className="h-4 w-4" />
            </IconActionButton>
            <IconActionButton
              label={`Ver detalle de Nota N° ${note.noteNumber}`}
              variant="blue"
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
