"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Ban,
  Calendar,
  FileText,
  MapPin,
  Phone,
  User,
  Wallet,
} from "lucide-react";
import { AppShell } from "@/src/components/layout/app-shell";
import { Badge, Button, Skeleton, type BadgeVariant } from "@/src/components/ui";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import { formatPhoneDisplay } from "@/src/lib/clients/normalize";
import { formatDateTimeVe, formatDateVe } from "@/src/lib/dates";
import { formatNumberVe } from "@/src/lib/format";
import type {
  DeliveryNoteDetail,
  DeliveryNoteEffectiveStatus,
} from "@/src/lib/delivery-notes/queries";

export function getDeliveryNoteStatusMeta(status: DeliveryNoteEffectiveStatus): {
  label: string;
  variant: BadgeVariant;
} {
  switch (status) {
    case "PAID":
      return { label: "Pagada", variant: "success" };
    case "OVERDUE":
      return { label: "Vencida", variant: "danger" };
    case "VOIDED":
      return { label: "Anulada", variant: "neutral" };
    default:
      return { label: "Pendiente", variant: "warning" };
  }
}

export function DeliveryNoteDetailSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando detalle de nota">
      <div className="ps-layer-1 rounded-[var(--ps-radius-lg)] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <Skeleton className="h-6 w-36" />
          <Skeleton className="h-6 w-28" />
        </div>
        <Skeleton className="h-4 w-64" />
      </div>
      <div className="ps-layer-1 rounded-[var(--ps-radius-lg)] p-5 space-y-3">
        <Skeleton className="h-5 w-48" />
        <Skeleton rounded="lg" className="h-16 w-full" />
        <Skeleton rounded="lg" className="h-16 w-full" />
      </div>
    </div>
  );
}

export interface DeliveryNoteDetailViewProps {
  note: DeliveryNoteDetail;
  embedded?: boolean;
  bcvIndicator?: BcvIndicatorData;
  userName?: string;
  userRole?: "admin" | "trabajador";
}

// Vista de detalle inmutable de nota de entrega con origen, saldo y espacio para pagos (6.5)
export function DeliveryNoteDetailView({
  note,
  embedded = false,
  bcvIndicator,
  userName,
  userRole = "admin",
}: DeliveryNoteDetailViewProps) {
  const statusMeta = getDeliveryNoteStatusMeta(note.status);

  const content = (
    <div className="space-y-5">
      {/* Banner de anulación (R11 / 6.6) */}
      {note.status === "VOIDED" ? (
        <div className="flex items-start gap-3 rounded-[var(--ps-radius-lg)] border border-[var(--ps-danger-border)] bg-[var(--ps-danger-bg)] p-4 text-[var(--ps-danger-text)]">
          <Ban className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="space-y-1 text-xs">
            <p className="text-sm font-semibold">Nota de entrega anulada</p>
            <p>
              <strong>Motivo:</strong> {note.voidReason ?? "—"}
            </p>
            <p>
              Anulada por <strong>{note.voidedByName ?? "Administrador"}</strong>
              {note.voidedAt ? ` el ${formatDateTimeVe(note.voidedAt)}` : ""}
            </p>
          </div>
        </div>
      ) : null}

      {/* Vínculo con cotización de origen (6.3 / R4) */}
      {note.quoteNumber ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--ps-radius-lg)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] p-3.5 text-[var(--ps-teal-800)]">
          <div className="flex items-center gap-2 text-xs">
            <FileText className="h-4 w-4 shrink-0" />
            <span>
              Generada desde la cotización{" "}
              <strong className="tabular-nums">{note.quoteNumber}</strong>
            </span>
          </div>
          {note.quoteId ? (
            <Link href={`/cotizaciones/${note.quoteId}`}>
              <Button size="sm" variant="secondary">
                Ver cotización
              </Button>
            </Link>
          ) : null}
        </div>
      ) : null}

      {/* Cliente y estado */}
      <section className="ps-layer-1 rounded-[var(--ps-radius-lg)] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ps-text-secondary)]">
              Cliente
            </p>
            <h2 className="text-lg font-bold text-[var(--ps-text)]">
              {note.clientName}
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--ps-text-secondary)]">
              {note.clientRif ? (
                <span className="font-medium tabular-nums">
                  RIF · {note.clientRif}
                </span>
              ) : null}
              {note.clientPhone ? (
                <span className="flex items-center gap-1 tabular-nums">
                  <Phone className="h-3.5 w-3.5 text-[var(--ps-teal-700)]" />
                  {formatPhoneDisplay(note.clientPhone)}
                </span>
              ) : null}
              {note.clientAddress ? (
                <span className="flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-[var(--ps-teal-700)]" />
                  {note.clientAddress}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col items-end gap-1.5">
            <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
            <span className="text-[11px] font-medium tabular-nums text-[var(--ps-text-secondary)]">
              Vence el {formatDateVe(note.dueDate)}
            </span>
            <span className="flex items-center gap-1.5 text-xs text-[var(--ps-text-secondary)]">
              <User className="h-3.5 w-3.5 text-[var(--ps-teal-700)]" />
              {note.creatorName}
              <span>·</span>
              <Calendar className="h-3.5 w-3.5 text-[var(--ps-teal-700)]" />
              {formatDateVe(note.issuedAt)}
            </span>
          </div>
        </div>
      </section>

      {/* Líneas congeladas con saldo referencial */}
      <section className="ps-layer-1 rounded-[var(--ps-radius-lg)] p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-[var(--ps-text)]">
            Productos ({note.items.length})
          </h3>
          <span className="text-xs text-[var(--ps-text-secondary)]">
            Valores congelados al emitir
          </span>
        </div>

        <div className="space-y-2.5">
          {note.items.map((item) => (
            <div
              key={item.id}
              className="flex flex-col gap-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-3.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[var(--ps-text)]">
                  {item.description}
                </p>
                <p className="mt-0.5 text-xs tabular-nums text-[var(--ps-text-secondary)]">
                  Cant: <strong className="text-[var(--ps-text)]">{item.quantity}</strong>{" "}
                  · Unit. Divisas ${formatNumberVe(item.priceDivisas)} · Unit. Ref. $
                  {formatNumberVe(item.priceReferencial)}
                </p>
                {item.discountLineRef > 0 ? (
                  <div className="mt-1">
                    <Badge variant="warning">
                      Descuento línea: -${formatNumberVe(item.discountLineRef)} ref.
                    </Badge>
                  </div>
                ) : null}
              </div>

              <div className="text-left sm:text-right text-xs tabular-nums space-y-0.5">
                <p className="font-bold text-[var(--ps-green-800)]">
                  Divisas: ${formatNumberVe(item.totalDivisas)}
                </p>
                <p className="font-bold text-[var(--ps-teal-700)]">
                  Ref: ${formatNumberVe(item.totalRef)}
                </p>
                <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                  Saldo ref.: ${formatNumberVe(item.pendingRefBalance)}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Totales dobles congelados, tasa BCV y saldo pendiente */}
      <section className="ps-layer-2 rounded-[var(--ps-radius-xl)] border border-[var(--ps-border)] p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <div>
            <p className="text-xs text-[var(--ps-text-secondary)]">
              Total Divisas ($)
            </p>
            <p className="mt-0.5 text-xl font-bold tabular-nums text-[var(--ps-green-800)]">
              ${formatNumberVe(note.totalDivisas)}
            </p>
          </div>

          <div>
            <p className="text-xs text-[var(--ps-text-secondary)]">
              Total Bs (${formatNumberVe(note.totalRef)} ref.)
            </p>
            <p className="mt-0.5 text-xl font-bold tabular-nums text-[var(--ps-teal-700)]">
              {formatNumberVe(note.totalBs)} Bs.
            </p>
          </div>

          <div>
            <p className="text-xs text-[var(--ps-text-secondary)]">
              Saldo pendiente ($ ref.)
            </p>
            <p className="mt-0.5 text-xl font-bold tabular-nums text-[var(--ps-text)]">
              ${formatNumberVe(note.pendingRefBalance)}
            </p>
          </div>

          <div>
            <p className="text-xs text-[var(--ps-text-secondary)]">
              Tasa BCV emisión ({note.bcvRateDate})
            </p>
            <p className="mt-0.5 text-base font-semibold tabular-nums text-[var(--ps-text)]">
              {formatNumberVe(note.bcvRate, 4)} Bs/$
            </p>
            {note.discountTotalRef > 0 ? (
              <p className="mt-1 text-xs font-medium text-[var(--ps-warn-text)]">
                Descuento global: -${formatNumberVe(note.discountTotalRef)} ref.
              </p>
            ) : null}
          </div>
        </div>
      </section>

      {note.notes ? (
        <section className="ps-layer-1 rounded-[var(--ps-radius-lg)] p-4 sm:p-5 space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ps-text-secondary)]">
            Observaciones de entrega
          </p>
          <p className="whitespace-pre-line text-sm text-[var(--ps-text)]">
            {note.notes}
          </p>
        </section>
      ) : null}

      {/* Espacio reservado para registro e historial de pagos (Fase 7) */}
      <section className="rounded-[var(--ps-radius-lg)] border border-dashed border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-4">
        <div className="flex items-center gap-2.5 text-xs text-[var(--ps-text-secondary)]">
          <Wallet className="h-4 w-4 shrink-0 text-[var(--ps-teal-700)]" />
          <span>
            El registro de abonos por línea, métodos combinados e historial de pagos se habilitará en la Fase 7.
          </span>
        </div>
      </section>
    </div>
  );

  if (embedded) return content;

  return (
    <AppShell
      title={`Nota N° ${note.noteNumber}`}
      subtitle={`Emitida el ${formatDateTimeVe(note.issuedAt)} · Por ${note.creatorName}`}
      bcvIndicator={bcvIndicator}
      userName={userName}
      userRole={userRole}
      headerActions={
        <Link href="/notas">
          <Button size="sm" variant="secondary" className="gap-1.5">
            <ArrowLeft className="h-4 w-4" />
            <span>Volver al listado</span>
          </Button>
        </Link>
      }
    >
      {content}
    </AppShell>
  );
}
