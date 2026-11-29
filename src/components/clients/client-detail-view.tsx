"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  FileText,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Wallet,
} from "lucide-react";
import {
  Button,
  Card,
  Skeleton,
} from "@/src/components/ui";
import { formatPhoneDisplay } from "@/src/lib/clients/normalize";
import type { ClientDetailItem } from "@/src/lib/clients/queries";
import { formatDateVe } from "@/src/lib/dates";
import { ClientFormModal } from "./client-form-modal";

export interface ClientDetailViewProps {
  client: ClientDetailItem;
  canManage: boolean;
  inModal?: boolean;
  onEditFromModal?: (client: ClientDetailItem) => void;
}

export function ClientDetailSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Cargando ficha de cliente">
      <Card layer={1} padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Skeleton className="h-7 w-64" />
          <div className="flex gap-2">
            <Skeleton rounded="full" className="h-10 w-28" />
            <Skeleton rounded="full" className="h-10 w-28" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      </Card>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card layer={1} padding="lg">
          <Skeleton className="h-36 w-full" />
        </Card>
        <Card layer={1} padding="lg">
          <Skeleton className="h-36 w-full" />
        </Card>
      </div>
    </div>
  );
}

// Ficha del cliente con datos generales y secciones preparadas para crédito e historial (4.5)
export function ClientDetailView({
  client,
  canManage,
  inModal = false,
  onEditFromModal,
}: ClientDetailViewProps) {
  const router = useRouter();
  const [editOpen, setEditOpen] = React.useState(false);
  const [accountOpen, setAccountOpen] = React.useState(false);
  const [historyOpen, setHistoryOpen] = React.useState(false);

  return (
    <div className="space-y-4">
      {!inModal ? (
        <div>
          <Link
            href="/clientes"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Volver al directorio de clientes
          </Link>
        </div>
      ) : null}

      <Card layer={1} padding="lg" className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-bold text-slate-900">{client.name}</h2>
            </div>
            <p className="text-sm font-medium text-slate-600 tabular-nums">
              {client.rif}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {client.phone ? (
              <a
                href={`https://wa.me/${client.phone}`}
                target="_blank"
                rel="noopener noreferrer"
                className="ps-pressable inline-flex items-center gap-2 rounded-full bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-emerald-700"
              >
                <MessageCircle className="h-4 w-4" />
                WhatsApp
              </a>
            ) : null}

            {canManage ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  if (inModal && onEditFromModal) {
                    onEditFromModal(client);
                  } else {
                    setEditOpen(true);
                  }
                }}
              >
                <Pencil className="h-4 w-4" />
                Editar
              </Button>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="ps-inset rounded-2xl p-4 space-y-1">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <Phone className="h-3.5 w-3.5" />
              Teléfono WhatsApp
            </p>
            <p className="text-sm font-semibold text-slate-900 tabular-nums">
              {formatPhoneDisplay(client.phone)}
            </p>
          </div>

          <div className="ps-inset rounded-2xl p-4 space-y-1">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <MapPin className="h-3.5 w-3.5" />
              Dirección fiscal / entrega
            </p>
            <p className="text-sm font-medium text-slate-900">
              {client.address ?? "Sin dirección registrada"}
            </p>
          </div>

          <div className="ps-inset rounded-2xl p-4 space-y-1">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <Calendar className="h-3.5 w-3.5" />
              Registro
            </p>
            <p className="text-sm font-medium text-slate-900 tabular-nums">
              {formatDateVe(client.createdAt)}
            </p>
            {client.createdByName ? (
              <p className="text-xs text-slate-500">
                Por {client.createdByName}
              </p>
            ) : null}
          </div>
        </div>
      </Card>

      <div className="space-y-3">
        <section className="overflow-hidden rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white shadow-xs">
          <button
            type="button"
            aria-expanded={accountOpen}
            aria-controls="client-account"
            onClick={() => setAccountOpen((open) => !open)}
            className="ps-pressable flex min-h-16 w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--ps-surface-subtle)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ps-teal-700)] sm:px-5"
          >
            <span className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--ps-radius-sm)] bg-[var(--ps-teal-soft)]/70 text-[var(--ps-teal-700)]">
                <Wallet className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[var(--ps-text)] sm:text-base">
                  Estado de cuenta y crédito
                </span>
                <span className="block text-xs text-[var(--ps-text-secondary)]">
                  Próximamente (Fase 7)
                </span>
              </span>
            </span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-[var(--ps-text-secondary)] transition-transform ${
                accountOpen ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </button>
          {accountOpen ? (
            <div
              id="client-account"
              className="space-y-3 border-t border-[var(--ps-border)] p-4 sm:p-5"
            >
              <p className="text-sm text-slate-600 max-w-prose">
                Aquí se mostrará el saldo pendiente en dólares referenciales,
                las notas a crédito vigentes y las facturas vencidas de este
                cliente.
              </p>
              <div className="ps-inset rounded-2xl p-4 flex items-center justify-between text-sm">
                <span className="text-slate-600">Saldo pendiente ref.</span>
                <span className="font-bold text-slate-900 tabular-nums">$ 0,00</span>
              </div>
            </div>
          ) : null}
        </section>

        <section className="overflow-hidden rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white shadow-xs">
          <button
            type="button"
            aria-expanded={historyOpen}
            aria-controls="client-history"
            onClick={() => setHistoryOpen((open) => !open)}
            className="ps-pressable flex min-h-16 w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--ps-surface-subtle)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ps-teal-700)] sm:px-5"
          >
            <span className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--ps-radius-sm)] bg-[var(--ps-teal-soft)]/70 text-[var(--ps-teal-700)]">
                <FileText className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[var(--ps-text)] sm:text-base">
                  Historial de compras y cotizaciones
                </span>
                <span className="block text-xs text-[var(--ps-text-secondary)]">
                  Próximamente (Fases 5–6)
                </span>
              </span>
            </span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-[var(--ps-text-secondary)] transition-transform ${
                historyOpen ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </button>
          {historyOpen ? (
            <div
              id="client-history"
              className="space-y-3 border-t border-[var(--ps-border)] p-4 sm:p-5"
            >
              <p className="text-sm text-slate-600 max-w-prose">
                Aquí se listarán las cotizaciones vigentes y las notas de
                entrega emitidas para este cliente, con acceso directo a su
                detalle y PDF.
              </p>
              <div className="ps-inset rounded-2xl p-4 text-sm text-slate-500">
                Sin documentos registrados en esta etapa.
              </div>
            </div>
          ) : null}
        </section>
      </div>

      <ClientFormModal
        open={editOpen}
        client={client}
        onClose={() => setEditOpen(false)}
        onSaved={() => {
          router.refresh();
        }}
      />

    </div>
  );
}
