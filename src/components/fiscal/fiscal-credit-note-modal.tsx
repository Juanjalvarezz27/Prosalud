"use client";

import * as React from "react";
import {
  Building2,
  Check,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
} from "lucide-react";
import { Button, Input, Modal } from "@/src/components/ui";
import { notify } from "@/src/lib/notify";
import { calculateFiscalDocument } from "@/src/lib/fiscal/calculator";
import {
  formatCorrelativo,
  formatNumeroControl,
} from "@/src/lib/fiscal/validation";
import type {
  ConfiguracionFiscalDto,
  FacturaFiscalDetailDto,
} from "@/src/lib/fiscal/types";
import { formatCentsVe, formatRateVe } from "@/src/lib/format";
import { parseDecimalToScaled } from "@/src/lib/money";

interface FiscalCreditNoteModalProps {
  open: boolean;
  onClose: () => void;
  factura: FacturaFiscalDetailDto;
  config: ConfiguracionFiscalDto;
  onCreated: (doc: FacturaFiscalDetailDto) => void;
}

interface ReturnLineState {
  itemId: string;
  productoId: string | null;
  codigo: string | null;
  descripcion: string;
  tipoImpuesto: "GRAVADO_16" | "REDUCIDO_8" | "EXENTO";
  alicuotaIva: string;
  precioUnitarioBaseBs: string;
  originalQty: number;
  returnedQty: number;
  maxQty: number;
  qty: number;
}

function normalizeItemMatchKey(
  productoId: string | null,
  descripcion: string
): string {
  if (productoId) return `pid:${productoId}`;
  return `desc:${descripcion.trim().toLowerCase()}`;
}

function fmtBs(val: string | number): string {
  return `${formatCentsVe(parseDecimalToScaled(String(val), 2))} Bs.`;
}

// Reconstruye el precio de lista esperado por el motor fiscal según el modo de catálogo
function toCatalogPriceBs(
  baseBsStr: string,
  tipoImpuesto: "GRAVADO_16" | "REDUCIDO_8" | "EXENTO",
  modoPrecioCatalogo: "MAS_IVA" | "IVA_INCLUIDO"
): string {
  const baseCents = parseDecimalToScaled(baseBsStr, 2);
  if (modoPrecioCatalogo !== "IVA_INCLUIDO" || tipoImpuesto === "EXENTO") {
    return (Number(baseCents) / 100).toFixed(2);
  }
  const factor = tipoImpuesto === "REDUCIDO_8" ? BigInt(108) : BigInt(116);
  const grossCents = (baseCents * factor + BigInt(50)) / BigInt(100);
  return (Number(grossCents) / 100).toFixed(2);
}

function computeReturnPreview(
  lines: ReturnLineState[],
  factura: FacturaFiscalDetailDto,
  config: ConfiguracionFiscalDto
) {
  const activeLines = lines.filter((l) => l.qty > 0);
  if (activeLines.length === 0) return null;
  try {
    return calculateFiscalDocument({
      tasaBcv: factura.tasaBcv,
      tipoContribuyente: config.tipoContribuyente,
      modoPrecioCatalogo: config.modoPrecioCatalogo,
      montoDivisasBs: 0,
      items: activeLines.map((l) => ({
        productoId: l.productoId,
        codigo: l.codigo,
        descripcion: l.descripcion,
        cantidad: l.qty,
        tipoImpuesto: l.tipoImpuesto,
        precioBs: toCatalogPriceBs(
          l.precioUnitarioBaseBs,
          l.tipoImpuesto,
          config.modoPrecioCatalogo
        ),
      })),
    });
  } catch {
    return null;
  }
}

// Modal guiado de devolución (Nota de Crédito) alineado visualmente con Facturar Nota
export function FiscalCreditNoteModal({
  open,
  onClose,
  factura,
  config,
  onCreated,
}: FiscalCreditNoteModalProps) {
  const buildInitialLines = React.useCallback((): ReturnLineState[] => {
    // Acumula cantidades ya acreditadas en Notas de Crédito emitidas para no devolver lo mismo dos veces
    const returnedByKey = new Map<string, number>();
    for (const deriv of factura.documentosDerivados) {
      if (deriv.tipoDocumento !== "NOTA_CREDITO" || deriv.estado !== "EMITIDA") {
        continue;
      }
      for (const dit of deriv.items ?? []) {
        const key = normalizeItemMatchKey(dit.productoId, dit.descripcion);
        const q = Number(dit.cantidad);
        if (Number.isFinite(q) && q > 0) {
          returnedByKey.set(key, (returnedByKey.get(key) ?? 0) + q);
        }
      }
    }

    return factura.items.map((it) => {
      const parsedQty = Number(it.cantidad);
      const originalQty =
        Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 1;
      const key = normalizeItemMatchKey(it.productoId, it.descripcion);
      const pendingReturned = returnedByKey.get(key) ?? 0;
      const appliedReturned = Math.min(originalQty, pendingReturned);
      returnedByKey.set(key, Math.max(0, pendingReturned - appliedReturned));
      const maxQty =
        Math.round(Math.max(0, originalQty - appliedReturned) * 1000) / 1000;

      return {
        itemId: it.id,
        productoId: it.productoId,
        codigo: it.codigo,
        descripcion: it.descripcion,
        tipoImpuesto: it.tipoImpuesto,
        alicuotaIva: it.alicuotaIva,
        precioUnitarioBaseBs: it.precioUnitarioBaseBs,
        originalQty,
        returnedQty: Math.round(appliedReturned * 1000) / 1000,
        maxQty,
        qty: 0,
      };
    });
  }, [factura.items, factura.documentosDerivados]);

  const suggestedDoc = formatCorrelativo(
    config.proximoNumeroNotaCredito,
    config.digitosCorrelativo,
    ""
  );
  const suggestedControl = formatNumeroControl(
    config.proximoNumeroControl,
    config.digitosControl,
    config.prefijoControl
  );

  const [lines, setLines] = React.useState<ReturnLineState[]>(buildInitialLines);
  const [numeroDocInput, setNumeroDocInput] = React.useState(suggestedDoc);
  const [numeroControlInput, setNumeroControlInput] =
    React.useState(suggestedControl);
  const [editingNumbers, setEditingNumbers] = React.useState(false);
  const [observaciones, setObservaciones] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const preview = computeReturnPreview(lines, factura, config);
  const availableLinesCount = lines.filter((l) => l.maxQty > 0).length;
  const selectedCount = lines.filter((l) => l.qty > 0).length;

  // Calcula saldo máximo acreditable considerando devoluciones previas emitidas
  const previouslyCreditedCents = factura.documentosDerivados
    .filter((d) => d.tipoDocumento === "NOTA_CREDITO" && d.estado === "EMITIDA")
    .reduce((acc, d) => acc + parseDecimalToScaled(d.totalBs, 2), BigInt(0));
  const originalTotalCents = parseDecimalToScaled(factura.totalAntesIgtfBs, 2);
  const remainingCents =
    originalTotalCents > previouslyCreditedCents
      ? originalTotalCents - previouslyCreditedCents
      : BigInt(0);
  const previewTotalCents = preview
    ? parseDecimalToScaled(preview.totalAntesIgtfBs, 2)
    : BigInt(0);
  const exceedsRemaining = previewTotalCents > remainingCents;
  const tasaLabel = formatRateVe(parseDecimalToScaled(factura.tasaBcv, 8), 4);

  function updateQty(itemId: string, nextQty: number) {
    setLines((prev) =>
      prev.map((line) => {
        if (line.itemId !== itemId) return line;
        const clamped = Math.max(0, Math.min(line.maxQty, nextQty));
        return { ...line, qty: Math.round(clamped * 1000) / 1000 };
      })
    );
  }

  function toggleLine(itemId: string) {
    setLines((prev) =>
      prev.map((line) => {
        if (line.itemId !== itemId || line.maxQty <= 0) return line;
        return { ...line, qty: line.qty > 0 ? 0 : line.maxQty };
      })
    );
  }

  function selectAll() {
    setLines((prev) =>
      prev.map((line) => ({ ...line, qty: line.maxQty > 0 ? line.maxQty : 0 }))
    );
  }

  function clearAll() {
    setLines((prev) => prev.map((line) => ({ ...line, qty: 0 })));
  }

  async function handleEmit() {
    const activeLines = lines.filter((l) => l.qty > 0);
    if (activeLines.length === 0 || !preview) {
      notify.error(
        "Selecciona al menos un producto para registrar la devolución."
      );
      return;
    }
    if (exceedsRemaining) {
      notify.error(
        "El monto a acreditar supera el saldo disponible de la factura original."
      );
      return;
    }
    if (!numeroDocInput.trim() || !numeroControlInput.trim()) {
      notify.error(
        "Indica el N° de Nota de Crédito y el N° de Control del talonario físico."
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/fiscal/documentos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipoDocumento: "NOTA_CREDITO",
          numeroDocumento: numeroDocInput.trim(),
          numeroControl: numeroControlInput.trim(),
          condicionPago: "CONTADO",
          tasaBcv: factura.tasaBcv,
          fechaTasaBcv: factura.fechaTasaBcv,
          clienteId: factura.clienteId,
          clienteNombre: factura.clienteNombre,
          clienteRif: factura.clienteRif,
          clienteDomicilioFiscal: factura.clienteDomicilioFiscal,
          clienteTelefono: factura.clienteTelefono,
          facturaAfectadaId: factura.id,
          observaciones:
            observaciones.trim() ||
            `Devolución sobre Factura N° ${factura.numeroDocumento}`,
          items: activeLines.map((l) => ({
            productoId: l.productoId,
            codigo: l.codigo,
            descripcion: l.descripcion,
            cantidad: l.qty,
            tipoImpuesto: l.tipoImpuesto,
            precioBs: toCatalogPriceBs(
              l.precioUnitarioBaseBs,
              l.tipoImpuesto,
              config.modoPrecioCatalogo
            ),
          })),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        documento?: FacturaFiscalDetailDto;
        error?: string;
      } | null;

      if (!res.ok || !data?.documento) {
        notify.error(data?.error ?? "No se pudo emitir la Nota de Crédito.");
        return;
      }

      notify.success(
        `Devolución registrada · Nota de Crédito N° ${data.documento.numeroDocumento}`
      );
      onCreated(data.documento);
      onClose();
    } catch {
      notify.error("Error de conexión al emitir la Nota de Crédito.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title={`Registrar Devolución · Factura N° ${factura.numeroDocumento}`}
      description="Marca los productos a devolver, confirma los números del talonario y emite la Nota de Crédito."
      titleIcon={<RotateCcw className="h-5 w-5" aria-hidden="true" />}
      size="2xl"
      footer={
        <div className="w-full space-y-2">
          <div className="flex w-full flex-wrap items-center justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={submitting}
              onClick={onClose}
            >
              Cancelar
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={
                submitting ||
                selectedCount === 0 ||
                !preview ||
                exceedsRemaining ||
                !numeroDocInput.trim() ||
                !numeroControlInput.trim()
              }
              onClick={() => void handleEmit()}
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Emitiendo Nota de Crédito…</span>
                </>
              ) : (
                <span>Emitir Nota de Crédito</span>
              )}
            </Button>
          </div>
          <p className="text-[10.5px] text-[var(--ps-text-secondary)]">
            Módulo de cálculo y control administrativo; no sustituye medios
            autorizados por el SENIAT. La emisión fiscal original es
            responsabilidad del contribuyente.
          </p>
        </div>
      }
    >
      <div className="relative">
        {submitting && (
          <div className="mb-3 flex items-center gap-2.5 rounded-[var(--ps-radius-md)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/70 px-3.5 py-2.5 text-xs font-medium text-[var(--ps-teal-800)]">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
            <span>
              Registrando Nota de Crédito y actualizando el Libro de Ventas…
            </span>
          </div>
        )}
        <div
          className={`grid grid-cols-1 gap-4 lg:grid-cols-12 ${
            submitting ? "pointer-events-none opacity-60" : ""
          }`}
        >
        {/* Columna izquierda: resumen compacto cliente + productos + motivo */}
        <div className="space-y-3.5 lg:col-span-7">
          {/* Franja compacta del cliente (sin repetir teléfono ni domicilio) */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <Building2
                className="h-4 w-4 shrink-0 text-[var(--ps-teal-700)]"
                aria-hidden="true"
              />
              <span className="font-bold text-[var(--ps-text)]">
                {factura.clienteNombre}
              </span>
              <span className="text-[var(--ps-text-secondary)]">
                · {factura.clienteRif}
              </span>
            </div>
            <span className="text-[11px] text-[var(--ps-text-secondary)] ps-tabular">
              BCV:{" "}
              <strong className="text-[var(--ps-text)]">{tasaLabel} Bs./$</strong>
            </span>
          </div>

          {/* Lista limpia de productos a devolver */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--ps-text-secondary)]">
                Marca qué productos se devuelven ({selectedCount} de{" "}
                {availableLinesCount} disponibles)
              </p>
              <div className="flex items-center gap-1.5">
                {availableLinesCount > 0 && (
                  <button
                    type="button"
                    onClick={selectAll}
                    className="rounded-full border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ps-teal-800)] transition hover:bg-[#d2eef2]"
                  >
                    Devolución total
                  </button>
                )}
                {selectedCount > 0 && (
                  <button
                    type="button"
                    onClick={clearAll}
                    className="rounded-full px-2 py-0.5 text-[11px] font-medium text-[var(--ps-text-secondary)] transition hover:bg-[var(--ps-inset)] hover:text-[var(--ps-text)]"
                  >
                    Limpiar
                  </button>
                )}
              </div>
            </div>

            <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
              {lines.map((line) => {
                const fullyReturned = line.maxQty <= 0;
                const checked = !fullyReturned && line.qty > 0;
                const isInt = Number.isInteger(line.maxQty);
                const showStepper = checked && line.maxQty > 1;
                const displayQty = fullyReturned
                  ? line.originalQty
                  : checked
                    ? line.qty
                    : line.maxQty;
                const lineSubCents =
                  (parseDecimalToScaled(line.precioUnitarioBaseBs, 2) *
                    BigInt(Math.round(displayQty * 1000)) +
                    BigInt(500)) /
                  BigInt(1000);

                return (
                  <div
                    key={line.itemId}
                    onClick={() => {
                      if (!fullyReturned) toggleLine(line.itemId);
                    }}
                    role="checkbox"
                    aria-checked={checked}
                    aria-disabled={fullyReturned}
                    tabIndex={fullyReturned ? -1 : 0}
                    onKeyDown={(e) => {
                      if (!fullyReturned && (e.key === " " || e.key === "Enter")) {
                        e.preventDefault();
                        toggleLine(line.itemId);
                      }
                    }}
                    className={`rounded-[var(--ps-radius-md)] p-3 transition select-none ${
                      fullyReturned
                        ? "cursor-not-allowed border border-dashed border-slate-200 bg-slate-50/80 opacity-65"
                        : checked
                          ? "cursor-pointer border-2 border-[var(--ps-teal-700)] bg-[var(--ps-teal-soft)]/55 shadow-xs"
                          : "cursor-pointer border border-[var(--ps-border)] bg-white hover:border-[var(--ps-teal-border)] hover:bg-[var(--ps-surface-subtle)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border transition ${
                            fullyReturned
                              ? "border-slate-200 bg-slate-100 text-slate-400"
                              : checked
                                ? "border-[var(--ps-teal-700)] bg-[var(--ps-teal-700)] text-white"
                                : "border-slate-300 bg-white text-transparent"
                          }`}
                        >
                          <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded px-1 text-[11px] font-bold ps-tabular ${
                                fullyReturned
                                  ? "bg-slate-200 text-slate-500"
                                  : checked
                                    ? "bg-[var(--ps-teal-700)] text-white"
                                    : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {fullyReturned ? line.originalQty : line.maxQty}×
                            </span>
                            <span
                              className={`truncate text-xs font-semibold ${
                                fullyReturned
                                  ? "line-through text-slate-400"
                                  : checked
                                    ? "text-[var(--ps-text)]"
                                    : "text-[var(--ps-text-secondary)]"
                              }`}
                            >
                              {line.descripcion}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--ps-text-secondary)] ps-tabular">
                            <span>Unit.: {fmtBs(line.precioUnitarioBaseBs)}</span>
                            {!fullyReturned && line.returnedQty > 0 && (
                              <span className="text-[10.5px] font-medium text-[var(--ps-teal-700)]">
                                · Ya devueltos: {line.returnedQty} de{" "}
                                {line.originalQty}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 text-right ps-tabular">
                        <p
                          className={`text-xs font-bold ${
                            fullyReturned
                              ? "text-slate-400 line-through"
                              : checked
                                ? "text-[var(--ps-teal-800)]"
                                : "text-slate-400"
                          }`}
                        >
                          {formatCentsVe(lineSubCents)} Bs.
                        </p>
                        <p
                          className={`text-[10.5px] font-medium ${
                            fullyReturned
                              ? "text-slate-500"
                              : checked
                                ? "text-[var(--ps-teal-700)]"
                                : "text-slate-400"
                          }`}
                        >
                          {fullyReturned
                            ? "Ya devuelto"
                            : checked
                              ? "Seleccionado"
                              : "No devolver"}
                        </p>
                      </div>
                    </div>

                    {showStepper && (
                      <div
                        className="mt-2.5 flex items-center justify-end gap-2 border-t border-[var(--ps-teal-border)] pt-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="text-[11px] font-medium text-[var(--ps-teal-800)]">
                          Cantidad a devolver (máx. {line.maxQty}):
                        </span>
                        <div className="flex items-center rounded-[var(--ps-radius-sm)] border border-[var(--ps-teal-border)] bg-white">
                          <button
                            type="button"
                            aria-label="Restar cantidad"
                            onClick={() => updateQty(line.itemId, line.qty - 1)}
                            disabled={line.qty <= 0}
                            className="flex h-6 w-6 items-center justify-center text-[var(--ps-text-secondary)] hover:bg-[var(--ps-inset)] disabled:opacity-40"
                          >
                            <Minus className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={line.maxQty}
                            step={isInt ? 1 : 0.001}
                            value={line.qty}
                            onChange={(e) => {
                              const parsed = Number(e.target.value);
                              updateQty(
                                line.itemId,
                                Number.isFinite(parsed) ? parsed : 0
                              );
                            }}
                            className="h-6 w-11 border-x border-[var(--ps-teal-border)] bg-white text-center text-xs font-semibold text-[var(--ps-text)] focus:outline-none ps-tabular"
                          />
                          <button
                            type="button"
                            aria-label="Sumar cantidad"
                            onClick={() => updateQty(line.itemId, line.qty + 1)}
                            disabled={line.qty >= line.maxQty}
                            className="flex h-6 w-6 items-center justify-center text-[var(--ps-text-secondary)] hover:bg-[var(--ps-inset)] disabled:opacity-40"
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <Input
            label="Motivo de la devolución (opcional)"
            placeholder="Ej. Producto devuelto en buen estado / ajuste de cantidad"
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
            maxLength={500}
          />
        </div>

        {/* Columna derecha: correlativo de devolución en solo lectura + desglose tributario */}
        <div className="self-start space-y-3 rounded-[var(--ps-radius-lg)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/30 p-4 lg:col-span-5">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[var(--ps-teal-800)]">
                Nota de Crédito a emitir
              </p>
              <button
                type="button"
                onClick={() => setEditingNumbers((prev) => !prev)}
                className="text-[11px] font-medium text-[var(--ps-teal-700)] hover:underline"
              >
                {editingNumbers ? "Listo" : "Ajustar N°"}
              </button>
            </div>
            <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white p-3">
              {editingNumbers ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Input
                    label="N° Nota Crédito *"
                    value={numeroDocInput}
                    onChange={(e) => setNumeroDocInput(e.target.value)}
                    required
                  />
                  <Input
                    label="N° de Control *"
                    value={numeroControlInput}
                    onChange={(e) => setNumeroControlInput(e.target.value)}
                    required
                  />
                </div>
              ) : (
                <div className="space-y-1.5 text-xs ps-tabular">
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--ps-text-secondary)]">
                      Nota de Crédito
                    </span>
                    <span className="font-bold text-[var(--ps-teal-800)]">
                      N° {numeroDocInput}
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
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1.5 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white p-3.5 text-xs ps-tabular">
            <div className="flex justify-between text-[var(--ps-text-secondary)]">
              <span>Exento (E)</span>
              <span>
                {preview ? fmtBs(preview.subtotalExentoBs) : "0,00 Bs."}
              </span>
            </div>
            <div className="flex justify-between text-[var(--ps-text-secondary)]">
              <span>Base imponible (16%)</span>
              <span>
                {preview ? fmtBs(preview.baseImponible16Bs) : "0,00 Bs."}
              </span>
            </div>
            <div className="flex justify-between text-[var(--ps-text-secondary)]">
              <span>IVA (16%)</span>
              <span>{preview ? fmtBs(preview.iva16Bs) : "0,00 Bs."}</span>
            </div>
            {preview && Number(preview.baseImponible8Bs) > 0 && (
              <>
                <div className="flex justify-between text-[var(--ps-text-secondary)]">
                  <span>Base (8%)</span>
                  <span>{fmtBs(preview.baseImponible8Bs)}</span>
                </div>
                <div className="flex justify-between text-[var(--ps-text-secondary)]">
                  <span>IVA (8%)</span>
                  <span>{fmtBs(preview.iva8Bs)}</span>
                </div>
              </>
            )}
            <div className="flex items-baseline justify-between border-t border-[var(--ps-border)] pt-2">
              <span className="font-bold text-[var(--ps-text)]">
                TOTAL A ACREDITAR
              </span>
              <span className="text-lg font-bold text-[var(--ps-teal-800)]">
                {preview ? fmtBs(preview.totalBs) : "0,00 Bs."}
              </span>
            </div>
            {preview && (
              <p className="text-right text-[11px] text-[var(--ps-text-secondary)]">
                Equiv. BCV: USD{" "}
                {formatCentsVe(parseDecimalToScaled(preview.totalRefUsdBcv, 2))}
              </p>
            )}
            {previouslyCreditedCents > BigInt(0) && (
              <p
                className={`pt-1 text-[11px] ${
                  exceedsRemaining
                    ? "font-semibold text-[var(--ps-danger-text)]"
                    : "text-[var(--ps-text-secondary)]"
                }`}
              >
                Saldo disponible acreditable: {formatCentsVe(remainingCents)}{" "}
                Bs.
              </p>
            )}
          </div>
        </div>
        </div>
      </div>
    </Modal>
  );
}
