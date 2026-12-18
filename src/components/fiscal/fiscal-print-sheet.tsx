"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { formatDateTimeVe, formatDateVe } from "@/src/lib/dates";
import { formatFiscalItemDescription } from "@/src/lib/fiscal/calculator";
import {
  TIPO_DOCUMENTO_LABELS,
  type FacturaFiscalDetailDto,
} from "@/src/lib/fiscal/types";
import { formatCentsVe, formatRateVe } from "@/src/lib/format";
import { parseDecimalToScaled } from "@/src/lib/money";

function formatBsStr(val: string): string {
  return formatCentsVe(parseDecimalToScaled(val, 2));
}

// Calcula el equivalente unitario en USD a la tasa BCV oficial con redondeo exacto en céntimos
function formatUnitUsdStr(unitBsStr: string, tasaBcvStr: string): string {
  const bsCents = parseDecimalToScaled(unitBsStr, 2);
  const rateScaled = parseDecimalToScaled(tasaBcvStr, 8);
  if (rateScaled <= BigInt(0)) return "0,00";
  const sign = bsCents < BigInt(0) ? BigInt(-1) : BigInt(1);
  const absNum = (bsCents < BigInt(0) ? -bsCents : bsCents) * BigInt(100_000_000);
  const usdCents = sign * ((absNum + rateScaled / BigInt(2)) / rateScaled);
  return formatCentsVe(usdCents);
}

function formatQtyVe(val: string): string {
  const num = Number(val);
  if (!Number.isFinite(num)) return val;
  if (Number.isInteger(num)) return String(num);
  return num.toFixed(3).replace(/0+$/, "").replace(".", ",");
}

function formatTasaDisplay(val: string): string {
  return formatRateVe(parseDecimalToScaled(val, 8), 4);
}

interface FiscalPrintSheetProps {
  documento: FacturaFiscalDetailDto;
  isPreview?: boolean;
}

// Hoja unificada de Copia Digital corporativa (100% color y nitidez en pantalla y al imprimir)
export function FiscalPrintSheet({
  documento,
  isPreview = false,
}: FiscalPrintSheetProps) {
  const isVoided = documento.estado === "ANULADA";
  const hasReduced8 = Number(documento.baseImponible8Bs) > 0;
  const hasIgtf = Number(documento.igtf3Bs) > 0;

  const fechaHora = formatDateTimeVe(documento.fechaEmision);
  const [fechaEmisionVe, horaEmisionVe] = fechaHora.split(" ");
  const fechaTasaVe = formatDateVe(documento.fechaTasaBcv);
  const fechaVencVe = documento.fechaVencimiento
    ? formatDateVe(documento.fechaVencimiento)
    : null;

  const docShortLabel =
    documento.tipoDocumento === "FACTURA"
      ? `Factura N° ${documento.numeroDocumento}`
      : `${TIPO_DOCUMENTO_LABELS[documento.tipoDocumento]} N° ${documento.numeroDocumento}`;

  return (
    <div
      className={
        isPreview
          ? "mx-auto w-full max-w-[816px] overflow-hidden rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white shadow-sm print:max-w-none print:rounded-none print:border-0 print:shadow-none"
          : "w-full bg-white"
      }
      style={{
        color: "#0f1d24",
        fontFamily: "var(--font-poppins), Arial, Helvetica, sans-serif",
        WebkitPrintColorAdjust: "exact",
        printColorAdjust: "exact",
        position: "relative",
      }}
    >
      {/* Sello diagonal ANULADA */}
      {isVoided && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
            zIndex: 10,
          }}
        >
          <div
            style={{
              transform: "rotate(-28deg)",
              border: "4px solid #b91c1c",
              padding: "16px 40px",
              textAlign: "center",
              color: "#b91c1c",
              opacity: 0.22,
            }}
          >
            <div style={{ fontSize: "48px", fontWeight: 800, letterSpacing: "5px" }}>
              ANULADA
            </div>
            {documento.anuladaEn && (
              <div style={{ fontSize: "12px", fontWeight: 600 }}>
                {formatDateTimeVe(documento.anuladaEn)}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Franja superior bicolor de marca ProSalud */}
      <div className="flex h-1.5 w-full">
        <div className="w-[65%] bg-[#0c5863]" />
        <div className="w-[35%] bg-[#22c55e]" />
      </div>

      {/* Encabezado corporativo compacto 100% nítido y a color */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
        <div className="max-w-md space-y-0.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt={documento.emisorRazonSocial}
            className="mb-2 h-7 w-auto object-contain"
          />
          <p className="text-xs font-bold text-[#0f1d24]">
            {documento.emisorRazonSocial}
          </p>
          <p className="text-[11px] font-semibold text-[#0c5863] ps-tabular">
            RIF: {documento.emisorRif} · Tel.: {documento.emisorTelefono}
          </p>
          <p className="text-[10.5px] leading-snug text-[#4b5e68]">
            {documento.emisorDomicilioFiscal}
          </p>
        </div>

        <div className="rounded-lg border border-[#b8e0dc] bg-[#ecf8f7] px-3.5 py-2 text-left sm:text-right ps-tabular">
          <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#0f766e]">
            {TIPO_DOCUMENTO_LABELS[documento.tipoDocumento]}
          </p>
          <p className="text-lg font-bold leading-tight text-[#0c5863]">
            N° {documento.numeroDocumento}
          </p>
          <p className="text-[11px] font-medium text-[#0f1d24]">
            Control N° {documento.numeroControl}
          </p>
          <span className="mt-1 inline-block rounded border border-[#b8e0dc] bg-white px-1.5 py-0.5 text-[9px] font-semibold text-[#0c5863]">
            COPIA DIGITAL · SIN DERECHO A CRÉDITO FISCAL
          </span>
        </div>
      </div>

      {/* Cuerpo del documento compacto para maximizar espacio de ítems */}
      <div className="space-y-3 px-5 py-3">
        {/* 1. Caja estructurada: Datos del Cliente + Detalles de Emisión */}
        <div className="grid grid-cols-1 overflow-hidden rounded-lg border border-slate-200 sm:grid-cols-[1.4fr_1fr]">
          <div className="space-y-0.5 border-b border-slate-200 px-3.5 py-2.5 text-xs sm:border-r sm:border-b-0">
            <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#0f766e]">
              Datos del cliente
            </p>
            <p className="text-xs font-bold text-[#0f1d24]">
              {documento.clienteNombre}
            </p>
            <p className="text-[11px] text-[#0f1d24] ps-tabular">
              <strong>RIF / C.I.:</strong> {documento.clienteRif} ·{" "}
              <strong>Tel.:</strong> {documento.clienteTelefono}
            </p>
            <p className="text-[10.5px] leading-snug text-[#4b5e68]">
              <strong className="text-[#0f1d24]">Domicilio fiscal:</strong>{" "}
              {documento.clienteDomicilioFiscal}
            </p>
          </div>

          <div className="bg-[#f6f9f9] px-3.5 py-2.5 text-xs">
            <p className="mb-1 text-[9.5px] font-bold uppercase tracking-wider text-[#0f766e]">
              Detalles de emisión
            </p>
            <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[10.5px] ps-tabular">
              <span className="text-[#4b5e68]">Fecha de Emisión:</span>
              <span className="text-right font-semibold text-[#0f1d24]">
                {fechaEmisionVe}
              </span>
              <span className="text-[#4b5e68]">Hora:</span>
              <span className="text-right font-semibold text-[#0f1d24]">
                {horaEmisionVe}
              </span>
              <span className="text-[#4b5e68]">Condición de pago:</span>
              <span className="text-right">
                <span
                  className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    documento.condicionPago === "CONTADO"
                      ? "border-[#bbf7d0] bg-[#eefbf3] text-[#15803d]"
                      : "border-[#b8e0dc] bg-[#ecf8f7] text-[#0c5863]"
                  }`}
                >
                  {documento.condicionPago === "CONTADO" ? "Contado" : "Crédito"}
                </span>
              </span>
              {documento.condicionPago === "CREDITO" && fechaVencVe ? (
                <>
                  <span className="text-[#4b5e68]">Vencimiento:</span>
                  <span className="text-right font-semibold text-[#0f1d24]">
                    {fechaVencVe}
                  </span>
                </>
              ) : (
                <>
                  <span className="text-[#4b5e68]">Elaboró:</span>
                  <span className="truncate text-right font-semibold text-[#0f1d24]">
                    {documento.creadoPorNombre}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Referencia de Factura Afectada + motivo de devolución (solo Nota de Crédito) */}
        {documento.facturaAfectadaNumero && (
          <div className="space-y-0.5 rounded-lg border border-[#b8e0dc] bg-[#ecf8f7] px-4 py-2 text-xs text-[#0c5863]">
            <p>
              <strong>Documento afectado:</strong> Factura N°{" "}
              <span className="ps-tabular">
                {documento.facturaAfectadaNumero}
              </span>{" "}
              · Control N°{" "}
              <span className="ps-tabular">
                {documento.facturaAfectadaControl ?? "—"}
              </span>
              {documento.facturaAfectadaFecha
                ? ` · Fecha: ${formatDateVe(documento.facturaAfectadaFecha)}`
                : ""}
            </p>
            {documento.observaciones && (
              <p className="text-[11px] text-[#0f1d24]">
                <strong className="text-[#0c5863]">Motivo:</strong>{" "}
                {documento.observaciones}
              </p>
            )}
          </div>
        )}

        {/* 2. Tabla de ítems densa y amplia para soportar muchos productos en 1 página */}
        <div className="min-h-[220px] overflow-hidden rounded-lg border border-slate-200">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[11.5px]">
              <thead>
                <tr className="border-b border-[#b8e0dc] bg-[#ecf8f7] text-[10.5px] font-semibold uppercase tracking-wide text-[#0c5863]">
                  <th className="w-12 px-2.5 py-1.5 text-center">Cant.</th>
                  <th className="px-2.5 py-1.5 text-left">Descripción</th>
                  <th className="w-24 px-2.5 py-1.5 text-right">
                    P. Unit. ($)
                  </th>
                  <th className="w-28 px-2.5 py-1.5 text-right">
                    P. Unit. (Bs.)
                  </th>
                  <th className="w-28 px-3 py-1.5 text-right">Total (Bs.)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 ps-tabular">
                {documento.items.map((item, idx) => (
                  <tr
                    key={item.id}
                    className={idx % 2 === 1 ? "bg-[#f9fbfb]" : "bg-white"}
                  >
                    <td className="px-2.5 py-1.5 text-center font-semibold text-[#0c5863]">
                      {formatQtyVe(item.cantidad)}
                    </td>
                    <td className="px-2.5 py-1.5 font-medium text-[#0f1d24]">
                      {formatFiscalItemDescription(
                        item.descripcion,
                        item.tipoImpuesto
                      )}
                    </td>
                    <td className="px-2.5 py-1.5 text-right text-[#4b5e68]">
                      {formatUnitUsdStr(
                        item.precioUnitarioBaseBs,
                        documento.tasaBcv
                      )}
                    </td>
                    <td className="px-2.5 py-1.5 text-right text-[#4b5e68]">
                      {formatBsStr(item.precioUnitarioBaseBs)}
                    </td>
                    <td className="px-3 py-1.5 text-right font-bold text-[#0f1d24]">
                      {formatBsStr(item.subtotalBaseBs)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 3. Bloque Inferior Equilibrado (2 columnas) */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_275px]">
          <div className="space-y-2">
            <div className="rounded-lg border border-slate-200 bg-[#f6f9f9] px-3.5 py-2.5">
              <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#0f766e]">
                Referencia tasa oficial BCV
              </p>
              <p className="mt-0.5 text-sm font-bold text-[#0c5863] ps-tabular">
                USD {formatBsStr(documento.totalRefUsdBcv)}
              </p>
              <p className="text-[10.5px] text-[#4b5e68] ps-tabular">
                Calculado a tasa BCV {formatTasaDisplay(documento.tasaBcv)}{" "}
                Bs./USD del {fechaTasaVe}
              </p>
            </div>

            {documento.observaciones && !documento.facturaAfectadaNumero && (
              <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[10.5px] text-[#4b5e68]">
                <strong className="text-[#0f1d24]">Observaciones:</strong>{" "}
                {documento.observaciones}
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white text-[11.5px] ps-tabular">
            <div className="space-y-1 px-3 py-2">
              <div className="flex justify-between text-[#4b5e68]">
                <span>Monto Exento (E)</span>
                <span className="font-medium text-[#0f1d24]">
                  {formatBsStr(documento.subtotalExentoBs)} Bs.
                </span>
              </div>
              <div className="flex justify-between text-[#4b5e68]">
                <span>Base Imponible (16%)</span>
                <span className="font-medium text-[#0f1d24]">
                  {formatBsStr(documento.baseImponible16Bs)} Bs.
                </span>
              </div>
              <div className="flex justify-between text-[#4b5e68]">
                <span>IVA (16%)</span>
                <span className="font-medium text-[#0f1d24]">
                  {formatBsStr(documento.iva16Bs)} Bs.
                </span>
              </div>
              {hasReduced8 && (
                <>
                  <div className="flex justify-between text-[#4b5e68]">
                    <span>Base Imponible (8%)</span>
                    <span className="font-medium text-[#0f1d24]">
                      {formatBsStr(documento.baseImponible8Bs)} Bs.
                    </span>
                  </div>
                  <div className="flex justify-between text-[#4b5e68]">
                    <span>IVA (8%)</span>
                    <span className="font-medium text-[#0f1d24]">
                      {formatBsStr(documento.iva8Bs)} Bs.
                    </span>
                  </div>
                </>
              )}
              {hasIgtf && (
                <>
                  <div className="flex justify-between text-[#4b5e68]">
                    <span>Base IGTF (3%)</span>
                    <span className="font-medium text-[#0f1d24]">
                      {formatBsStr(documento.baseIgtfBs)} Bs.
                    </span>
                  </div>
                  <div className="flex justify-between text-[#4b5e68]">
                    <span>IGTF (3%)</span>
                    <span className="font-medium text-[#0f1d24]">
                      {formatBsStr(documento.igtf3Bs)} Bs.
                    </span>
                  </div>
                </>
              )}
            </div>
            <div className="flex items-baseline justify-between bg-[#0c5863] px-3.5 py-2.5 text-white">
              <span className="text-xs font-bold">TOTAL A PAGAR (Bs.)</span>
              <span className="text-sm font-bold">
                {formatBsStr(documento.totalBs)} Bs.
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Aviso discreto justo encima del pie de página */}
      <div className="px-6 pb-2 text-center text-[10px] text-slate-400">
        Soporte administrativo sin validez fiscal. El original válido es emitido
        por el medio autorizado por el SENIAT.
      </div>

      {/* Pie de página corporativo real */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-[#f6f9f9] px-6 py-2.5 text-[10.5px] text-[#4b5e68] ps-tabular">
        <span>
          {documento.emisorRazonSocial} · RIF {documento.emisorRif} ·{" "}
          {documento.emisorTelefono}
        </span>
        <span className="font-medium">
          Copia digital sin derecho a crédito fiscal · {docShortLabel} · Página
          1 de 1
        </span>
      </div>
    </div>
  );
}

// Portal temporal para imprimir la Copia Digital en hoja Carta estándar con márgenes limpios
export function FiscalPrintPortal({
  active,
  children,
}: {
  active: boolean;
  children: React.ReactNode;
}) {
  if (!active || typeof document === "undefined") return null;

  return createPortal(
    <div className="fiscal-print-host hidden print:block">
      <style>{`@page { size: 215.9mm 279.4mm; margin: 10mm 12mm; } @media print { * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; } }`}</style>
      {children}
    </div>,
    document.body
  );
}

// Helper que activa la clase de impresión y dispara window.print()
export function triggerFiscalWindowPrint(onBeforePrint?: () => void) {
  onBeforePrint?.();
  document.body.classList.add("fiscal-printing-active");
  const cleanup = () => {
    document.body.classList.remove("fiscal-printing-active");
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  window.setTimeout(() => {
    window.print();
    window.setTimeout(cleanup, 1500);
  }, 120);
}
