"use client";

import * as React from "react";
import Link from "next/link";
import {
  Calendar,
  Eye,
  FileText,
  Plus,
  Search,
  User,
} from "lucide-react";
import {
  Badge,
  Button,
  EmptyState,
  IconActionButton,
  Input,
  Pagination,
  Skeleton,
  SkeletonPagination,
  type BadgeVariant,
} from "@/src/components/ui";
import { useUrlSearchFilters } from "@/src/hooks/use-url-filters";
import { formatDateVe } from "@/src/lib/dates";
import { formatNumberVe } from "@/src/lib/format";
import { QuoteDetailModal } from "./quote-detail-modal";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import type {
  QuoteListItem,
  QuoteListResponse,
} from "@/src/lib/quotes/queries";

export interface QuotesListProps {
  data: QuoteListResponse;
  canCreateQuote?: boolean;
  canDeleteQuote?: boolean;
  canCreateClient?: boolean;
  bcvIndicator?: BcvIndicatorData;
  onCreateQuote?: () => void;
}

function QuoteCardsSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 6 }, (_, index) => (
        <div
          key={index}
          className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-4 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-6 w-28" />
          </div>
          <Skeleton className="mt-3 h-5 w-3/4" />
          <Skeleton className="mt-1.5 h-3.5 w-1/3" />
          <div className="mt-4 space-y-2 border-t border-[var(--ps-border)] pt-3">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function QuotesListSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando cotizaciones">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton className="h-12 w-56" />
        <Skeleton className="h-11 w-full sm:max-w-sm" />
      </div>
      <QuoteCardsSkeleton />
      <SkeletonPagination />
    </div>
  );
}

// Listado paginado en servidor con filtros (cliente/texto, estado, creador, fecha) y vigencia (5.2)
export function QuotesList({
  data,
  canCreateQuote = true,
  canDeleteQuote = false,
  canCreateClient = true,
  bcvIndicator,
  onCreateQuote,
}: QuotesListProps) {
  const [selectedQuoteId, setSelectedQuoteId] = React.useState<string | null>(
    null
  );
  const { query, setQuery, isPending, applyFilter } = useUrlSearchFilters(
    data.filters.q
  );

  const activeStatus = data.filters.status;
  const activeCreatorId = data.filters.createdById ?? "";
  const activeDate = data.filters.date ?? "";
  const hasActiveFilters = Boolean(
    data.filters.q ||
      activeStatus !== "all" ||
      activeCreatorId ||
      activeDate ||
      data.filters.clientId
  );

  function handleClearAll() {
    setQuery("");
    applyFilter({
      q: null,
      status: null,
      createdById: null,
      clientId: null,
      date: null,
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-12 min-w-12 items-center justify-center rounded-2xl bg-[var(--ps-teal-soft)] px-2 text-lg font-bold tabular-nums text-[var(--ps-teal-700)]">
            {formatNumberVe(data.pagination.total, 0)}
          </span>
          <div>
            <p className="text-sm font-semibold text-[var(--ps-text)]">
              {data.pagination.total === 1
                ? "cotización encontrada"
                : "cotizaciones encontradas"}
            </p>
          </div>
        </div>

        <div className="w-full sm:max-w-sm">
          <Input
            aria-label="Buscar cotizaciones por número, cliente, RIF o creador"
            placeholder="Número, cliente, RIF o creador…"
            surface="white"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
        </div>
      </div>

      {/* Listado de tarjetas de cotización (D8 / 5.6) */}
      {isPending ? (
        <QuoteCardsSkeleton />
      ) : data.items.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" aria-hidden="true" />}
          title="No hay cotizaciones encontradas"
          description={
            hasActiveFilters
              ? "Prueba ajustando los filtros de búsqueda, fecha o creador."
              : "Aún no se han generado cotizaciones en el sistema."
          }
          action={
            hasActiveFilters ? (
              <Button type="button" variant="secondary" onClick={handleClearAll}>
                Quitar filtros
              </Button>
            ) : canCreateQuote ? (
              onCreateQuote ? (
                <Button
                  type="button"
                  variant="primary"
                  className="gap-1.5"
                  onClick={onCreateQuote}
                >
                  <Plus className="h-4 w-4" />
                  <span>Crear primera cotización</span>
                </Button>
              ) : (
                <Link href="/cotizaciones/nueva">
                  <Button variant="primary" className="gap-1.5">
                    <Plus className="h-4 w-4" />
                    <span>Crear primera cotización</span>
                  </Button>
                </Link>
              )
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data.items.map((quote) => (
            <QuoteCard
              key={quote.id}
              quote={quote}
              onOpen={() => setSelectedQuoteId(quote.id)}
            />
          ))}
        </div>
      )}

      {/* Paginación real en servidor */}
      <Pagination pagination={data.pagination} itemLabel="cotizaciones" />

      {selectedQuoteId ? (
        <QuoteDetailModal
          key={selectedQuoteId}
          quoteId={selectedQuoteId}
          canEdit={canCreateQuote}
          canDelete={canDeleteQuote}
          canCreateClient={canCreateClient}
          bcvIndicator={bcvIndicator}
          onClose={() => setSelectedQuoteId(null)}
        />
      ) : null}
    </div>
  );
}

function QuoteCard({
  quote,
  onOpen,
}: {
  quote: QuoteListItem;
  onOpen: () => void;
}) {
  return (
    <article className="relative flex flex-col justify-between rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-4 shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--ps-green-border)] hover:shadow-md">
      <button
        type="button"
        aria-label={`Ver detalle de la cotización ${quote.quoteNumber}`}
        onClick={onOpen}
        className="absolute inset-0 z-0 cursor-pointer rounded-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ps-teal-700)]"
      />

      <div className="pointer-events-none relative z-10 flex flex-col gap-3">
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h3 className="line-clamp-1 min-w-0 flex-1 text-sm font-semibold text-[var(--ps-text)]">
              {quote.clientName}
            </h3>
            {quote.isConverted ? (
              <Badge variant="info">
                Nota #{quote.convertedToNoteNumber ?? "—"}
              </Badge>
            ) : (
              <Badge variant={quote.validity.badgeVariant as BadgeVariant}>
                {quote.validity.label}
              </Badge>
            )}
          </div>
          <p className="mt-0.5 text-xs font-medium tabular-nums text-[var(--ps-text-secondary)]">
            <span className="text-[var(--ps-muted-text)]">
              #{String(quote.sequenceNumber).padStart(4, "0")}
            </span>{" "}
            · {quote.clientRif ? `RIF · ${quote.clientRif}` : "Cliente sin RIF registrado"} ·{" "}
            {quote.itemsCount} {quote.itemsCount === 1 ? "línea" : "líneas"}
          </p>
        </div>

        {/* Totales dobles (R3) */}
        <div className="space-y-1.5 border-t border-[var(--ps-border)] pt-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs text-[var(--ps-text-secondary)]">
              Total Divisas ($)
            </span>
            <span className="text-sm font-bold tabular-nums text-[var(--ps-green-800)]">
              ${formatNumberVe(quote.totalDivisas)}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs text-[var(--ps-text-secondary)]">
              Total Referencial (Bs)
            </span>
            <span className="text-sm font-bold tabular-nums text-[var(--ps-teal-700)]">
              {formatNumberVe(quote.totalBs)} Bs.
            </span>
          </div>
        </div>

        {/* Pie de tarjeta: creador, fecha y acción secundaria independiente (D8) */}
        <div className="flex items-center justify-between gap-2 border-t border-[var(--ps-border)] pt-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ps-text-secondary)]">
            <span className="flex min-w-0 items-center gap-1">
              <User className="h-3.5 w-3.5 shrink-0 text-[var(--ps-teal-700)]" />
              <span className="truncate">{quote.creatorName}</span>
            </span>
            <span className="flex items-center gap-1 tabular-nums">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-[var(--ps-teal-700)]" />
              <span>{formatDateVe(quote.createdAt)}</span>
            </span>
          </div>

          <div className="pointer-events-auto flex shrink-0 items-center gap-1">
            <IconActionButton
              label={`Ver detalle de ${quote.quoteNumber}`}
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
