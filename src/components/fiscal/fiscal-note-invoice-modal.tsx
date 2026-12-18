"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  FilePlus2,
  FileText,
  ReceiptText,
  Search,
} from "lucide-react";
import { Badge, Button, Input, Modal, Skeleton } from "@/src/components/ui";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import {
  addCaracasDays,
  formatCalendarDateIso,
  formatDateVe,
  getCaracasCalendarDate,
} from "@/src/lib/dates";
import {
  calculateFiscalDocument,
  convertRefUsdToBsCents,
} from "@/src/lib/fiscal/calculator";
import type { PendingDeliveryNoteForFiscalDto } from "@/src/lib/fiscal/service";
import type {
  CondicionPagoFiscal,
  ConfiguracionFiscalDto,
  FacturaFiscalDetailDto,
  TipoImpuestoFiscal,
} from "@/src/lib/fiscal/types";
import {
  formatCorrelativo,
  formatNumeroControl,
  isValidVenezuelanRif,
  normalizeRifFiscal,
} from "@/src/lib/fiscal/validation";
import { formatCentsVe } from "@/src/lib/format";
import { centsToDecimalString, parseDecimalToScaled } from "@/src/lib/money";
import { notify } from "@/src/lib/notify";

interface FiscalNoteInvoiceModalProps {
  open: boolean;
  config: ConfiguracionFiscalDto;
  bcvIndicator: BcvIndicatorData;
  onClose: () => void;
  onOpenManual: () => void;
  onEmitted: (doc: FacturaFiscalDetailDto) => void;
}

interface PreparedLine {
  productoId: string | null;
  descripcion: string;
  cantidad: number;
  precioUsd: string;
  precioBs: string;
  tipoImpuesto: TipoImpuestoFiscal;
  paymentMethodLabel: string;
}

function computeNotePreview(params: {
  selectedNote: PendingDeliveryNoteForFiscalDto | null;
  lines: PreparedLine[];
  activeTasaStr: string;
  modoPrecioCatalogo: ConfiguracionFiscalDto["modoPrecioCatalogo"];
  tipoContribuyente: ConfiguracionFiscalDto["tipoContribuyente"];
  montoDivisasBs: string;
}) {
  if (!params.selectedNote || params.lines.length === 0 || !params.activeTasaStr) {
    return null;
  }
  try {
    return calculateFiscalDocument({
      items: params.lines.map((l) => ({
        productoId: l.productoId,
        descripcion: l.descripcion,
        cantidad: l.cantidad,
        precioBs: l.precioBs,
        tipoImpuesto: l.tipoImpuesto,
      })),
      tasaBcv: params.activeTasaStr,
      modoPrecioCatalogo: params.modoPrecioCatalogo,
      tipoContribuyente: params.tipoContribuyente,
      montoDivisasBs: params.montoDivisasBs || undefined,
    });
  } catch {
    return null;
  }
}

// Flujo guiado en 2 clics: elegir Nota de Entrega -> confirmar N° de Control y emitir
export function FiscalNoteInvoiceModal({
  open,
  config,
  bcvIndicator,
  onClose,
  onOpenManual,
  onEmitted,
}: FiscalNoteInvoiceModalProps) {
  const todayIso = React.useMemo(
    () => formatCalendarDateIso(getCaracasCalendarDate()),
    []
  );
  const [search, setSearch] = React.useState("");
  const [selectedDate, setSelectedDate] = React.useState(todayIso);
  const [notes, setNotes] = React.useState<PendingDeliveryNoteForFiscalDto[]>([]);
  const [loadingNotes, setLoadingNotes] = React.useState(false);

  const [selectedNote, setSelectedNote] =
    React.useState<PendingDeliveryNoteForFiscalDto | null>(null);
  const [lines, setLines] = React.useState<PreparedLine[]>([]);

  // Campos editables solo si faltan o están incompletos en la ficha del cliente
  const [clienteRif, setClienteRif] = React.useState("");
  const [clienteDomicilio, setClienteDomicilio] = React.useState("");
  const [clienteTelefono, setClienteTelefono] = React.useState("");
  const [condicionPago, setCondicionPago] =
    React.useState<CondicionPagoFiscal>("CONTADO");
  const [numeroFacturaInput, setNumeroFacturaInput] = React.useState("");
  const [numeroControlInput, setNumeroControlInput] = React.useState("");
  const [editingNumbers, setEditingNumbers] = React.useState(false);
  const [montoDivisasBs, setMontoDivisasBs] = React.useState("");
  const [emitting, setEmitting] = React.useState(false);

  const defaultDueDateIso = React.useMemo(
    () => formatCalendarDateIso(addCaracasDays(getCaracasCalendarDate(), 10)),
    []
  );

  const activeTasaStr = bcvIndicator.value
    ? Number(bcvIndicator.value).toFixed(4)
    : "";
  const fechaTasaBcv =
    bcvIndicator.effectiveDate ?? formatCalendarDateIso(getCaracasCalendarDate());

  const nextFacturaNumber = React.useMemo(
    () =>
      formatCorrelativo(
        config.proximoNumeroFactura,
        config.digitosCorrelativo,
        config.serieFactura
      ),
    [config]
  );

  const nextControlNumber = React.useMemo(
    () =>
      formatNumeroControl(
        config.proximoNumeroControl,
        config.digitosControl,
        config.prefijoControl
      ),
    [config]
  );

  // Carga las notas pendientes filtradas por fecha (por defecto hoy) y búsqueda
  React.useEffect(() => {
    if (!open || selectedNote) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setLoadingNotes(true);
      const params = new URLSearchParams({ limit: "30" });
      if (search.trim()) params.set("search", search.trim());
      if (selectedDate) params.set("date", selectedDate);
      fetch(`/api/fiscal/notas-entrega-pendientes?${params.toString()}`, {
        cache: "no-store",
      })
        .then((r) => r.json())
        .then((d: { notes?: PendingDeliveryNoteForFiscalDto[] }) => {
          if (active) setNotes(d.notes ?? []);
        })
        .catch(() => {
          if (active) notify.error("No se pudieron cargar las Notas de Entrega.");
        })
        .finally(() => {
          if (active) setLoadingNotes(false);
        });
    }, search.trim() ? 220 : 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, search, selectedDate, selectedNote]);

  function handleSelectNote(note: PendingDeliveryNoteForFiscalDto) {
    if (!activeTasaStr) {
      notify.error("No hay una tasa BCV oficial activa en el sistema.");
      return;
    }
    const rateScaled = parseDecimalToScaled(activeTasaStr, 8);
    setSelectedNote(note);
    setClienteRif(note.clienteRif);
    setClienteDomicilio(note.clienteDomicilioFiscal);
    setClienteTelefono(note.clienteTelefono);
    setCondicionPago(note.condicionPagoSugerida);
    setNumeroFacturaInput(nextFacturaNumber);
    setNumeroControlInput(nextControlNumber);
    setEditingNumbers(false);
    setMontoDivisasBs("");
    setLines(
      note.items.map((it) => ({
        productoId: it.productoId,
        descripcion: it.descripcion,
        cantidad: it.cantidad,
        precioUsd: it.precioRefUsd,
        precioBs: centsToDecimalString(
          convertRefUsdToBsCents(it.precioRefUsd, rateScaled)
        ),
        tipoImpuesto: it.tipoImpuesto,
        paymentMethodLabel: it.paymentMethodLabel,
      }))
    );
  }

  const calc = computeNotePreview({
    selectedNote,
    lines,
    activeTasaStr,
    modoPrecioCatalogo: config.modoPrecioCatalogo,
    tipoContribuyente: config.tipoContribuyente,
    montoDivisasBs,
  });

  const missingDomicilio = clienteDomicilio.trim().length < 5;
  const invalidRif = !isValidVenezuelanRif(clienteRif);
  const missingPhone = clienteTelefono.trim().length < 7;
  const needsClientData =
    selectedNote !== null && (missingDomicilio || invalidRif || missingPhone);

  function handleCloseModal() {
    if (emitting) return;
    setSelectedNote(null);
    setSearch("");
    onClose();
  }

  async function handleEmit() {
    if (!selectedNote || !calc || emitting) return;
    if (invalidRif) {
      notify.error("RIF o Cédula inválido (ej. J-50435652-2 o V-12345678).");
      return;
    }
    if (missingDomicilio) {
      notify.error("Completa el domicilio fiscal del cliente para poder emitir.");
      return;
    }
    if (missingPhone) {
      notify.error("El teléfono del cliente es obligatorio.");
      return;
    }
    if (!numeroFacturaInput.trim() || !numeroControlInput.trim()) {
      notify.error("Indica el N° de Factura y el N° de Control del talonario físico.");
      return;
    }

    setEmitting(true);
    try {
      const res = await fetch("/api/fiscal/documentos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipoDocumento: "FACTURA",
          numeroDocumento: numeroFacturaInput.trim(),
          numeroControl: numeroControlInput.trim(),
          condicionPago,
          fechaVencimiento:
            condicionPago === "CREDITO"
              ? selectedNote.dueDate || defaultDueDateIso
              : null,
          tasaBcv: activeTasaStr,
          fechaTasaBcv,
          clienteId: selectedNote.clienteId,
          clienteNombre: selectedNote.clienteNombre,
          clienteRif: normalizeRifFiscal(clienteRif),
          clienteDomicilioFiscal: clienteDomicilio.trim(),
          clienteTelefono: clienteTelefono.trim(),
          notaEntregaId: selectedNote.id,
          montoDivisasBs:
            config.tipoContribuyente === "ESPECIAL" && montoDivisasBs.trim()
              ? montoDivisasBs.trim()
              : null,
          items: lines.map((l) => ({
            productoId: l.productoId,
            descripcion: l.descripcion,
            cantidad: l.cantidad,
            tipoImpuesto: l.tipoImpuesto,
            precioBs: l.precioBs,
          })),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        documento?: FacturaFiscalDetailDto;
        error?: string;
      } | null;

      if (!res.ok || !data?.documento) {
        notify.error(data?.error ?? "No se pudo emitir la factura fiscal.");
        return;
      }

      notify.success(
        `Factura N° ${data.documento.numeroDocumento} emitida correctamente.`
      );
      setSelectedNote(null);
      setSearch("");
      onEmitted(data.documento);
    } catch {
      notify.error("Error de conexión al emitir la factura.");
    } finally {
      setEmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={handleCloseModal}
      title={
        selectedNote
          ? `Facturar Nota de Entrega N° ${selectedNote.noteNumber}`
          : "Facturar Nota de Entrega"
      }
      description={
        selectedNote
          ? "Revisa los datos fiscales, la condición de pago y emite la factura."
          : "Selecciona una Nota de Entrega pendiente para generar su factura fiscal al instante."
      }
      titleIcon={
        selectedNote ? (
          <button
            type="button"
            disabled={emitting}
            onClick={() => setSelectedNote(null)}
            title="Volver al listado de notas"
            aria-label="Volver al listado de notas"
            className="flex h-full w-full items-center justify-center rounded-[var(--ps-radius-md)] text-[var(--ps-teal-700)] transition hover:bg-[var(--ps-teal-soft)] disabled:opacity-50"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : (
          <ReceiptText className="h-5 w-5" aria-hidden="true" />
        )
      }
      size="2xl"
      footer={
        selectedNote ? (
          <div className="w-full space-y-2">
            <div className="flex w-full flex-wrap items-center justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={emitting}
                onClick={handleCloseModal}
              >
                Cancelar
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={emitting}
                loadingText="Emitiendo factura…"
                disabled={
                  !calc ||
                  invalidRif ||
                  missingDomicilio ||
                  missingPhone ||
                  !numeroFacturaInput.trim() ||
                  !numeroControlInput.trim()
                }
                onClick={() => void handleEmit()}
              >
                Emitir e ir a impresión
              </Button>
            </div>
            <p className="text-[10.5px] text-[var(--ps-text-secondary)]">
              Módulo de cálculo y control administrativo; no sustituye medios
              autorizados por el SENIAT. La emisión fiscal original es
              responsabilidad del contribuyente.
            </p>
          </div>
        ) : (
          <div className="flex w-full flex-wrap items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                handleCloseModal();
                onOpenManual();
              }}
            >
              <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              <span>Factura manual</span>
            </Button>
            <Button variant="outline" size="sm" onClick={handleCloseModal}>
              Cerrar
            </Button>
          </div>
        )
      }
    >
      {!selectedNote ? (
        <div className="space-y-4">
          {/* Barra de búsqueda + filtro por fecha (default: hoy) */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="sm:col-span-7">
              <Input
                placeholder="Buscar Nota de Entrega por número, cliente o RIF…"
                leftIcon={<Search className="h-4 w-4" aria-hidden="true" />}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2 sm:col-span-5">
              <div className="min-w-0 flex-1">
                <Input
                  type="date"
                  aria-label="Filtrar notas por fecha"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                />
              </div>
              {selectedDate !== todayIso && (
                <Button
                  size="sm"
                  variant="outline"
                  className="shrink-0"
                  onClick={() => setSelectedDate(todayIso)}
                >
                  Hoy
                </Button>
              )}
            </div>
          </div>

          {loadingNotes ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-28 w-full" />
            </div>
          ) : notes.length === 0 ? (
            <div className="rounded-[var(--ps-radius-lg)] border border-dashed border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-8 text-center text-xs text-[var(--ps-text-secondary)]">
              <FileText
                className="mx-auto mb-2 h-7 w-7 text-[var(--ps-teal-700)]/60"
                aria-hidden="true"
              />
              <p className="text-sm font-semibold text-[var(--ps-text)]">
                Sin Notas de Entrega pendientes para{" "}
                {selectedDate ? selectedDate.split("-").reverse().join("/") : "esta búsqueda"}
              </p>
              <p className="mt-1">
                Selecciona otra fecha arriba o emite una factura manual si lo necesitas.
              </p>
            </div>
          ) : (
            <div className="grid max-h-[460px] grid-cols-1 gap-3 overflow-y-auto pr-0.5 sm:grid-cols-2">
              {notes.map((note) => (
                <div
                  key={note.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleSelectNote(note)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleSelectNote(note);
                    }
                  }}
                  className="ps-pressable group flex cursor-pointer flex-col justify-between gap-3 rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-3.5 text-left shadow-2xs transition hover:border-[var(--ps-teal-border)] hover:bg-[var(--ps-teal-soft)]/25 focus-visible:outline-2 focus-visible:outline-[var(--ps-teal-700)]"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center rounded-md border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] px-2 py-0.5 text-xs font-bold text-[var(--ps-teal-800)] ps-tabular">
                        Nota N° {note.noteNumber}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ps-text-secondary)] ps-tabular">
                        <Calendar className="h-3 w-3" aria-hidden="true" />
                        {formatDateVe(note.issuedAt)}
                      </span>
                    </div>

                    <p className="truncate text-sm font-bold text-[var(--ps-text)]">
                      {note.clienteNombre}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--ps-text-secondary)] ps-tabular">
                      <span>{note.clienteRif || "Sin RIF"}</span>
                      <span>·</span>
                      <span>
                        {note.items.length}{" "}
                        {note.items.length === 1 ? "ítem" : "ítems"}
                      </span>
                      {note.paymentSummaryLabel && (
                        <span className="inline-flex items-center rounded-full border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/70 px-2 py-0.5 text-[10px] font-semibold text-[var(--ps-teal-800)]">
                          {note.paymentSummaryLabel}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-[var(--ps-border)] pt-2.5">
                    <div>
                      <p className="text-[10px] font-medium uppercase tracking-wide text-[var(--ps-text-secondary)]">
                        Base fiscal (BCV)
                      </p>
                      <p className="text-sm font-bold text-[var(--ps-text)] ps-tabular">
                        {activeTasaStr
                          ? `${formatCentsVe(
                              convertRefUsdToBsCents(
                                note.totalRef,
                                parseDecimalToScaled(activeTasaStr, 8)
                              )
                            )} Bs.`
                          : `$${formatCentsVe(parseDecimalToScaled(note.totalRef, 2))}`}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectNote(note);
                      }}
                    >
                      Facturar
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 text-xs lg:grid-cols-[minmax(0,1fr)_320px]">
          {/* Columna izquierda: Cliente e Ítems */}
          <div className="min-w-0 space-y-4">
            {/* Ficha del cliente */}
            <div className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-3.5 shadow-2xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--ps-radius-sm)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] text-[var(--ps-teal-700)]">
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[var(--ps-text)]">
                      {selectedNote.clienteNombre}
                    </p>
                    <p className="text-[11px] text-[var(--ps-text-secondary)] ps-tabular">
                      Tasa oficial BCV: <strong>{activeTasaStr} Bs./$</strong>
                    </p>
                  </div>
                </div>
                {!needsClientData && (
                  <Badge
                    variant="success"
                    icon={<CheckCircle2 className="h-3.5 w-3.5" />}
                  >
                    Datos fiscales completos
                  </Badge>
                )}
              </div>

              {!needsClientData ? (
                <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 border-t border-[var(--ps-border)] pt-2.5 text-[11px] text-[var(--ps-text-secondary)]">
                  <span>
                    <strong className="text-[var(--ps-text)]">RIF:</strong>{" "}
                    <span className="ps-tabular">
                      {normalizeRifFiscal(clienteRif)}
                    </span>
                  </span>
                  <span>
                    <strong className="text-[var(--ps-text)]">Tel.:</strong>{" "}
                    <span className="ps-tabular">{clienteTelefono}</span>
                  </span>
                  <span className="w-full">
                    <strong className="text-[var(--ps-text)]">
                      Domicilio fiscal:
                    </strong>{" "}
                    {clienteDomicilio}
                  </span>
                </div>
              ) : (
                <div className="mt-3 space-y-2.5 rounded-[var(--ps-radius-md)] border border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)]/45 p-3">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--ps-warn-text)]">
                    <AlertTriangle
                      className="h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Completa los datos fiscales faltantes (se guardarán en el
                      cliente):
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {invalidRif && (
                      <Input
                        label="RIF / Cédula *"
                        placeholder="J-50435652-2"
                        value={clienteRif}
                        onChange={(e) => setClienteRif(e.target.value)}
                      />
                    )}
                    {missingPhone && (
                      <Input
                        label="Teléfono *"
                        placeholder="+58 412-0000000"
                        value={clienteTelefono}
                        onChange={(e) => setClienteTelefono(e.target.value)}
                      />
                    )}
                  </div>
                  {missingDomicilio && (
                    <Input
                      label="Domicilio Fiscal * (obligatorio SENIAT)"
                      placeholder="Dirección fiscal completa del cliente"
                      value={clienteDomicilio}
                      onChange={(e) => setClienteDomicilio(e.target.value)}
                    />
                  )}
                </div>
              )}
            </div>

            {/* Tarjetas responsive de productos con método de pago por línea y selector IVA */}
            <div className="space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ps-text-secondary)]">
                  Productos ({lines.length})
                </span>
                <span className="text-[11px] text-[var(--ps-text-secondary)]">
                  Referencia de pago por línea
                </span>
              </div>

              <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
                {lines.map((line, idx) => {
                  const unitCents = parseDecimalToScaled(line.precioBs, 2);
                  const lineSubCents = unitCents * BigInt(line.cantidad);
                  const unitUsdCents = parseDecimalToScaled(line.precioUsd, 2);
                  const lineSubUsdCents = unitUsdCents * BigInt(line.cantidad);
                  const paymentLabel =
                    line.paymentMethodLabel ||
                    selectedNote.paymentSummaryLabel ||
                    "";
                  const isCashOnly = paymentLabel === "Efectivo $";
                  const isPending = paymentLabel === "Pendiente";
                  const payPillClass = isCashOnly
                    ? "border-[var(--ps-green-border)] bg-[var(--ps-green-soft)] text-[var(--ps-green-800)]"
                    : isPending
                      ? "border-[var(--ps-muted-border)] bg-[var(--ps-muted-bg)] text-[var(--ps-muted-text)]"
                      : "border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] text-[var(--ps-teal-800)]";

                  return (
                    <div
                      key={`${line.descripcion}-${idx}`}
                      className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white p-3 shadow-2xs"
                    >
                      {/* Fila 1: Cantidad + Producto + Subtotal Bs. y $ */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold leading-snug text-[var(--ps-text)]">
                            <span className="mr-1.5 inline-block rounded bg-[var(--ps-teal-soft)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--ps-teal-800)] ps-tabular">
                              {line.cantidad}×
                            </span>
                            {line.descripcion}
                          </p>
                        </div>
                        <div className="shrink-0 text-right ps-tabular">
                          <p className="text-xs font-bold text-[var(--ps-text)]">
                            {formatCentsVe(lineSubCents)} Bs.
                          </p>
                          <p className="text-[11px] font-semibold text-[var(--ps-teal-700)]">
                            ${formatCentsVe(lineSubUsdCents)}
                          </p>
                        </div>
                      </div>

                      {/* Fila 2: Unitario ($ y Bs.) + Método de pago de la línea */}
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ps-border)] pt-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-[var(--ps-text-secondary)] ps-tabular">
                            Unit.:{" "}
                            <strong className="text-[var(--ps-text)]">
                              ${formatCentsVe(unitUsdCents)}
                            </strong>{" "}
                            · {formatCentsVe(unitCents)} Bs.
                          </span>
                          {paymentLabel && (
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${payPillClass}`}
                            >
                              {paymentLabel}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Columna derecha: Resumen de Factura (solo lectura por defecto) y Desglose Tributario */}
          <div className="self-start space-y-3 rounded-[var(--ps-radius-lg)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/30 p-3.5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[var(--ps-teal-800)]">
                  Factura a emitir
                </p>
                <button
                  type="button"
                  onClick={() => setEditingNumbers((prev) => !prev)}
                  className="text-[11px] font-medium text-[var(--ps-teal-700)] hover:underline"
                >
                  {editingNumbers ? "Listo" : "Ajustar N°"}
                </button>
              </div>

              <div className="space-y-2.5 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white p-3">
                {editingNumbers ? (
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      label="N° de Factura *"
                      value={numeroFacturaInput}
                      onChange={(e) => setNumeroFacturaInput(e.target.value)}
                    />
                    <Input
                      label="N° de Control *"
                      value={numeroControlInput}
                      onChange={(e) => setNumeroControlInput(e.target.value)}
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5 text-xs ps-tabular">
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--ps-text-secondary)]">
                        Factura
                      </span>
                      <span className="font-bold text-[var(--ps-teal-800)]">
                        N° {numeroFacturaInput}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--ps-text-secondary)]">
                        Control
                      </span>
                      <span className="font-semibold text-[var(--ps-text)]">
                        {numeroControlInput}
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-t border-[var(--ps-border)] pt-1.5">
                      <span className="text-[var(--ps-text-secondary)]">
                        Condición
                      </span>
                      <Badge
                        variant={
                          condicionPago === "CONTADO" ? "success" : "info"
                        }
                        hideDefaultIcon
                      >
                        {condicionPago === "CONTADO"
                          ? "Contado"
                          : `Crédito · Vence ${formatDateVe(
                              selectedNote.dueDate || defaultDueDateIso
                            )}`}
                      </Badge>
                    </div>
                  </div>
                )}

                {config.tipoContribuyente === "ESPECIAL" && (
                  <div className="border-t border-[var(--ps-border)] pt-2.5">
                    <Input
                      label="Monto cobrado en divisas (Bs.) — IGTF 3%"
                      placeholder="0.00"
                      value={montoDivisasBs}
                      onChange={(e) => setMontoDivisasBs(e.target.value)}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Desglose Tributario */}
            {calc && (
              <div className="space-y-1.5 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white p-3 ps-tabular">
                <div className="flex justify-between text-[var(--ps-text-secondary)]">
                  <span>Exento (E)</span>
                  <span>{formatCentsVe(calc.subtotalExentoBsCents)} Bs.</span>
                </div>
                <div className="flex justify-between text-[var(--ps-text-secondary)]">
                  <span>Base imponible (16%)</span>
                  <span>{formatCentsVe(calc.baseImponible16BsCents)} Bs.</span>
                </div>
                <div className="flex justify-between text-[var(--ps-text-secondary)]">
                  <span>IVA (16%)</span>
                  <span>{formatCentsVe(calc.iva16BsCents)} Bs.</span>
                </div>
                {calc.baseImponible8BsCents > 0n && (
                  <>
                    <div className="flex justify-between text-[var(--ps-text-secondary)]">
                      <span>Base imponible (8%)</span>
                      <span>
                        {formatCentsVe(calc.baseImponible8BsCents)} Bs.
                      </span>
                    </div>
                    <div className="flex justify-between text-[var(--ps-text-secondary)]">
                      <span>IVA (8%)</span>
                      <span>{formatCentsVe(calc.iva8BsCents)} Bs.</span>
                    </div>
                  </>
                )}
                {calc.igtf3BsCents > 0n && (
                  <div className="flex justify-between text-[var(--ps-text-secondary)]">
                    <span>IGTF (3%)</span>
                    <span>{formatCentsVe(calc.igtf3BsCents)} Bs.</span>
                  </div>
                )}
                <div className="flex items-baseline justify-between border-t border-[var(--ps-border)] pt-2">
                  <span className="text-xs font-bold text-[var(--ps-text)]">
                    TOTAL A PAGAR
                  </span>
                  <span className="text-base font-bold text-[var(--ps-teal-800)]">
                    {formatCentsVe(calc.totalBsCents)} Bs.
                  </span>
                </div>
                <p className="text-right text-[11px] text-[var(--ps-text-secondary)]">
                  Equiv. BCV: USD {formatCentsVe(calc.totalRefUsdBcvCents)}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
