"use client";

import * as React from "react";
import {
  CalendarDays,
  Download,
  FileSpreadsheet,
  ReceiptText,
  RotateCcw,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Skeleton,
} from "@/src/components/ui";
import {
  formatCalendarDateIso,
  formatDateVe,
  getCaracasCalendarDate,
} from "@/src/lib/dates";
import type {
  LibroVentasReport,
  LibroVentasRow,
} from "@/src/lib/fiscal/libro-ventas";
import { formatCentsVe } from "@/src/lib/format";
import { parseDecimalToScaled } from "@/src/lib/money";
import { notify } from "@/src/lib/notify";

const MONTH_NAMES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

interface GroupedLedgerEntry {
  key: string;
  invoice: LibroVentasRow | null;
  invoiceNumber: string;
  clientName: string;
  clientRif: string;
  returns: LibroVentasRow[];
  netTotalCents: bigint;
  netBase16Cents: bigint;
  netIva16Cents: bigint;
}

function fmtCellBs(val: string | bigint): string {
  const cents = typeof val === "bigint" ? val : parseDecimalToScaled(val, 2);
  return formatCentsVe(cents);
}

function parseIsoParts(iso: string): { year: number; month: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]) };
}

// Agrupa cada factura junto a sus devoluciones asociadas en una sola tarjeta ordenada
function groupRowsByInvoice(rows: LibroVentasRow[]): GroupedLedgerEntry[] {
  const groups = new Map<string, GroupedLedgerEntry>();
  const order: string[] = [];

  for (const r of rows) {
    const isReturn = Boolean(r.numeroNotaCredito);
    const refNumber = isReturn
      ? r.numeroFacturaAfectada || `NC-${r.numeroNotaCredito}`
      : r.numeroFactura || r.id;

    let entry = groups.get(refNumber);
    if (!entry) {
      entry = {
        key: refNumber,
        invoice: null,
        invoiceNumber: refNumber,
        clientName: r.nombreCliente,
        clientRif: r.rifCliente,
        returns: [],
        netTotalCents: BigInt(0),
        netBase16Cents: BigInt(0),
        netIva16Cents: BigInt(0),
      };
      groups.set(refNumber, entry);
      order.push(refNumber);
    }

    if (isReturn) {
      entry.returns.push(r);
    } else {
      entry.invoice = r;
      entry.clientName = r.nombreCliente;
      entry.clientRif = r.rifCliente;
    }

    entry.netTotalCents += parseDecimalToScaled(r.totalVentasIncIvaBs, 2);
    entry.netBase16Cents += parseDecimalToScaled(r.baseImponible16Bs, 2);
    entry.netIva16Cents += parseDecimalToScaled(r.impuestoIva16Bs, 2);
  }

  return order.map((k) => groups.get(k)!);
}

// Vista agrupada por factura del Libro de Ventas (con exportación oficial mensual de 19 columnas)
export function FiscalLibroVentasPanel() {
  const nowCal = React.useMemo(() => getCaracasCalendarDate(), []);
  const todayIso = React.useMemo(() => formatCalendarDateIso(nowCal), [nowCal]);

  const [dateFilter, setDateFilter] = React.useState(todayIso);
  const [showFullMonth, setShowFullMonth] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [report, setReport] = React.useState<LibroVentasReport | null>(null);

  const activePeriod = React.useMemo(() => {
    const parsed = parseIsoParts(dateFilter);
    return parsed ?? { year: nowCal.year, month: nowCal.month };
  }, [dateFilter, nowCal.year, nowCal.month]);

  React.useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      fetch(
        `/api/fiscal/libro-ventas?year=${activePeriod.year}&month=${activePeriod.month}&format=json`,
        { cache: "no-store" }
      )
        .then(async (res) => {
          const data = (await res.json().catch(() => null)) as
            | (LibroVentasReport & { error?: string })
            | null;
          if (!active) return;
          if (!res.ok || !data || data.error) {
            notify.error(
              data?.error ?? "No se pudo cargar el Libro de Ventas."
            );
            return;
          }
          setReport(data);
        })
        .catch(() => {
          if (active) {
            notify.error("Error de conexión al consultar el Libro de Ventas.");
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [activePeriod.year, activePeriod.month]);

  function handleExport(format: "xlsx" | "csv") {
    const url = `/api/fiscal/libro-ventas?year=${activePeriod.year}&month=${activePeriod.month}&format=${format}`;
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `Libro_Ventas_SENIAT_${activePeriod.year}-${String(activePeriod.month).padStart(2, "0")}.${format}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  const selectedDateVe = dateFilter ? formatDateVe(dateFilter) : "";
  const monthLabel = `${MONTH_NAMES[activePeriod.month - 1] ?? ""} ${activePeriod.year}`;

  const visibleRows = React.useMemo(() => {
    if (!report) return [];
    if (showFullMonth || !selectedDateVe) return report.rows;
    return report.rows.filter((r) => r.fecha === selectedDateVe);
  }, [report, showFullMonth, selectedDateVe]);

  const groupedEntries = React.useMemo(
    () => groupRowsByInvoice(visibleRows),
    [visibleRows]
  );

  return (
    <div className="space-y-4">
      {/* Filtro por fecha (hoy por defecto) + exportación mensual SENIAT */}
      <Card className="p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-44">
              <Input
                id="libro-date"
                type="date"
                label="Fecha"
                value={dateFilter}
                onChange={(e) => {
                  setDateFilter(e.target.value || todayIso);
                  setShowFullMonth(false);
                }}
              />
            </div>
            <Button
              type="button"
              variant={showFullMonth ? "secondary" : "outline"}
              size="sm"
              onClick={() => setShowFullMonth((prev) => !prev)}
            >
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              <span>
                {showFullMonth
                  ? `Viendo ${monthLabel}`
                  : `Ver todo ${monthLabel}`}
              </span>
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={() => handleExport("xlsx")}
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              <span>Exportar Excel ({monthLabel})</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleExport("csv")}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>CSV</span>
            </Button>
          </div>
        </div>
      </Card>

      {/* Tarjetas agrupadas por factura (con sus devoluciones adentro) */}
      {loading ? (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
        </div>
      ) : groupedEntries.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            title={
              showFullMonth
                ? `Sin operaciones fiscales en ${monthLabel}`
                : `Sin operaciones fiscales el ${selectedDateVe}`
            }
            description={
              showFullMonth
                ? "No se registraron facturas ni devoluciones en el mes seleccionado."
                : "Cambia la fecha o haz clic en «Ver todo el mes» para consultar las demás operaciones."
            }
            action={
              !showFullMonth && report && report.rows.length > 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowFullMonth(true)}
                >
                  <CalendarDays className="h-4 w-4" aria-hidden="true" />
                  <span>
                    Ver todo {monthLabel} ({report.rows.length})
                  </span>
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {groupedEntries.map((group) => {
            const inv = group.invoice;
            const isVoided = inv?.estado === "ANULADA";
            const hasReturns = group.returns.length > 0;

            return (
              <Card
                key={group.key}
                className={`flex flex-col justify-between gap-3 p-4 ${
                  isVoided
                    ? "border-[var(--ps-danger-border)] bg-[var(--ps-danger-bg)]/15"
                    : ""
                }`}
              >
                <div className="space-y-3">
                  {/* Encabezado de la factura principal */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--ps-radius-sm)] border ${
                          isVoided
                            ? "border-[var(--ps-danger-border)] bg-[var(--ps-danger-bg)] text-[var(--ps-danger-text)]"
                            : "border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] text-[var(--ps-teal-700)]"
                        }`}
                      >
                        <ReceiptText className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[var(--ps-text)] ps-tabular">
                          Factura N° {group.invoiceNumber}
                        </p>
                        <p className="text-[11px] text-[var(--ps-text-secondary)] ps-tabular">
                          {inv
                            ? `Op. #${inv.numeroOperacion} · Control ${inv.numeroControl} · ${inv.fecha}`
                            : "Devolución sobre factura de otro período"}
                        </p>
                      </div>
                    </div>
                    {inv ? (
                      <Badge
                        variant={
                          inv.estado === "EMITIDA" ? "success" : "danger"
                        }
                        hideDefaultIcon
                      >
                        {inv.estado === "EMITIDA" ? "Emitida" : "Anulada"}
                      </Badge>
                    ) : (
                      <Badge variant="info" hideDefaultIcon>
                        Devolución
                      </Badge>
                    )}
                  </div>

                  {/* Cliente + monto original de la factura */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[var(--ps-text)]">
                        {group.clientName}
                      </p>
                      <p className="text-[11px] text-[var(--ps-text-secondary)]">
                        {group.clientRif}
                      </p>
                    </div>
                    {inv && (
                      <div className="text-right ps-tabular">
                        <p className="text-xs font-bold text-[var(--ps-text)]">
                          {fmtCellBs(inv.totalVentasIncIvaBs)} Bs.
                        </p>
                        <p className="text-[10.5px] text-[var(--ps-text-secondary)]">
                          Base {fmtCellBs(inv.baseImponible16Bs)} · IVA{" "}
                          {fmtCellBs(inv.impuestoIva16Bs)}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Devoluciones agrupadas debajo de su misma factura */}
                  {hasReturns && (
                    <div className="space-y-1.5">
                      <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wide text-[var(--ps-teal-800)]">
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        <span>
                          Devoluciones asociadas ({group.returns.length})
                        </span>
                      </p>
                      <div className="space-y-1.5">
                        {group.returns.map((ret) => (
                          <div
                            key={ret.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--ps-radius-sm)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/35 px-3 py-2 text-xs ps-tabular"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-[var(--ps-text)]">
                                  Devolución N° {ret.numeroNotaCredito}
                                </span>
                                {ret.estado === "ANULADA" && (
                                  <Badge variant="danger" hideDefaultIcon>
                                    Anulada
                                  </Badge>
                                )}
                              </div>
                              <p className="text-[10.5px] text-[var(--ps-text-secondary)]">
                                Op. #{ret.numeroOperacion} · Control{" "}
                                {ret.numeroControl} · {ret.fecha}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="font-bold text-[var(--ps-danger-text)]">
                                {fmtCellBs(ret.totalVentasIncIvaBs)} Bs.
                              </p>
                              <p className="text-[10.5px] text-[var(--ps-text-secondary)]">
                                Base {fmtCellBs(ret.baseImponible16Bs)} · IVA{" "}
                                {fmtCellBs(ret.impuestoIva16Bs)}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Pie de tarjeta: neto consolidado (solo si tiene devoluciones) o desglose final */}
                <div className="flex items-center justify-between gap-2 border-t border-[var(--ps-border)] pt-2.5 ps-tabular">
                  <div className="text-[11px] text-[var(--ps-text-secondary)]">
                    <span>
                      Base 16%: {fmtCellBs(group.netBase16Cents)} Bs.
                    </span>{" "}
                    ·{" "}
                    <span>IVA 16%: {fmtCellBs(group.netIva16Cents)} Bs.</span>
                  </div>
                  <div className="text-right">
                    <span className="mr-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--ps-text-secondary)]">
                      {hasReturns ? "Neto" : "Total"}
                    </span>
                    <span
                      className={`text-sm font-bold ${
                        group.netTotalCents < BigInt(0)
                          ? "text-[var(--ps-danger-text)]"
                          : isVoided && !hasReturns
                            ? "text-[var(--ps-text-secondary)]"
                            : "text-[var(--ps-teal-800)]"
                      }`}
                    >
                      {fmtCellBs(group.netTotalCents)} Bs.
                    </span>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <p className="text-center text-[11px] text-[var(--ps-text-secondary)]">
        La exportación Excel (.xlsx) y CSV genera el Libro de Ventas mensual
        completo de {monthLabel} (19 columnas SENIAT) listo para el contador.
      </p>
    </div>
  );
}
