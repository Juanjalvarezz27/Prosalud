"use client";

import * as React from "react";
import {
  ArrowLeft,
  BookOpen,
  Eye,
  FilePlus2,
  ListChecks,
  ReceiptText,
  Search,
  Settings2,
} from "lucide-react";
import { AppShell } from "@/src/components/layout/app-shell";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Pagination,
  Select,
  Skeleton,
} from "@/src/components/ui";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import { formatDateVe } from "@/src/lib/dates";
import type { ListFiscalDocumentsResult } from "@/src/lib/fiscal/service";
import {
  TIPO_DOCUMENTO_LABELS,
  type ConfiguracionFiscalDto,
  type EstadoDocumentoFiscal,
  type FacturaFiscalDetailDto,
  type TipoDocumentoFiscal,
} from "@/src/lib/fiscal/types";
import { formatCentsVe } from "@/src/lib/format";
import { parseDecimalToScaled } from "@/src/lib/money";
import { notify } from "@/src/lib/notify";
import { FiscalConfigPanel } from "./fiscal-config-panel";
import { FiscalDocumentDetail } from "./fiscal-document-detail";
import { FiscalEmitForm } from "./fiscal-emit-form";
import { FiscalLibroVentasPanel } from "./fiscal-libro-ventas";
import { FiscalNoteInvoiceModal } from "./fiscal-note-invoice-modal";

type FiscalMainTab = "historial" | "libro" | "config";

interface FiscalPageClientProps {
  initialList: ListFiscalDocumentsResult;
  initialConfig: ConfiguracionFiscalDto;
  initialDateIso: string;
  canCreate: boolean;
  canVoid: boolean;
  canConfig: boolean;
  bcvIndicator: BcvIndicatorData;
  userName: string;
  userRole: "admin" | "trabajador";
}

function fmtBs(val: string): string {
  return `${formatCentsVe(parseDecimalToScaled(val, 2))} Bs.`;
}

// Módulo simplificado de Facturación Fiscal: 3 pestañas + facturación rápida de Notas de Entrega
export function FiscalPageClient({
  initialList,
  initialConfig,
  initialDateIso,
  canCreate,
  canVoid,
  canConfig,
  bcvIndicator,
  userName,
  userRole,
}: FiscalPageClientProps) {
  const [activeTab, setActiveTab] = React.useState<FiscalMainTab>("historial");
  const [config, setConfig] =
    React.useState<ConfiguracionFiscalDto>(initialConfig);
  const [listData, setListData] =
    React.useState<ListFiscalDocumentsResult>(initialList);
  const [loadingList, setLoadingList] = React.useState(false);

  // Filtros del historial (por defecto: solo documentos de hoy)
  const [page, setPage] = React.useState(initialList.page);
  const [search, setSearch] = React.useState("");
  const [tipoFilter, setTipoFilter] = React.useState<
    TipoDocumentoFiscal | "ALL"
  >("FACTURA");
  const [estadoFilter, setEstadoFilter] = React.useState<
    EstadoDocumentoFiscal | "ALL"
  >("ALL");
  const [dateFilter, setDateFilter] = React.useState(initialDateIso);
  const isFirstFilterRender = React.useRef(true);

  // Modal rápido de 2 clics para facturar Notas de Entrega
  const [noteModalOpen, setNoteModalOpen] = React.useState(false);

  // Subvistas puntuales (Detalle o Emisión manual / NC / ND)
  const [selectedDoc, setSelectedDoc] =
    React.useState<FacturaFiscalDetailDto | null>(null);
  const [loadingDetail, setLoadingDetail] = React.useState(false);
  const [manualEmitMode, setManualEmitMode] = React.useState(false);
  const [derivedTarget, setDerivedTarget] = React.useState<{
    tipo: "NOTA_CREDITO" | "NOTA_DEBITO";
    factura: FacturaFiscalDetailDto;
  } | null>(null);

  const fetchList = React.useCallback(
    async (nextPage = 1) => {
      setLoadingList(true);
      try {
        const params = new URLSearchParams({
          page: String(nextPage),
          pageSize: "20",
          tipoDocumento: tipoFilter,
          estado: estadoFilter,
        });
        if (search.trim()) params.set("search", search.trim());
        if (dateFilter) {
          params.set("from", dateFilter);
          params.set("to", dateFilter);
        }

        const res = await fetch(`/api/fiscal/documentos?${params.toString()}`, {
          cache: "no-store",
        });
        const data = (await res.json().catch(() => null)) as
          | (ListFiscalDocumentsResult & { error?: string })
          | null;
        if (!res.ok || !data || data.error) {
          notify.error(data?.error ?? "No se pudo actualizar el historial.");
          return;
        }
        setListData(data);
        setPage(data.page);
      } catch {
        notify.error("Error de conexión al consultar documentos fiscales.");
      } finally {
        setLoadingList(false);
      }
    },
    [tipoFilter, estadoFilter, search, dateFilter]
  );

  // Recarga automáticamente al cambiar fecha, tipo o estado
  React.useEffect(() => {
    if (isFirstFilterRender.current) {
      isFirstFilterRender.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      void fetchList(1);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [dateFilter, tipoFilter, estadoFilter, fetchList]);

  const refreshConfig = React.useCallback(async () => {
    try {
      const res = await fetch("/api/fiscal/configuracion", {
        cache: "no-store",
      });
      const data = (await res.json().catch(() => null)) as {
        configuracion?: ConfiguracionFiscalDto;
      } | null;
      if (res.ok && data?.configuracion) {
        setConfig(data.configuracion);
      }
    } catch {
      // Silencioso
    }
  }, []);

  const openDocumentDetail = React.useCallback(async (id: string) => {
    setLoadingDetail(true);
    setManualEmitMode(false);
    setDerivedTarget(null);
    setActiveTab("historial");
    try {
      const res = await fetch(`/api/fiscal/documentos/${id}`, {
        cache: "no-store",
      });
      const data = (await res.json().catch(() => null)) as {
        documento?: FacturaFiscalDetailDto;
        configuracion?: ConfiguracionFiscalDto;
        error?: string;
      } | null;
      if (!res.ok || !data?.documento) {
        notify.error(data?.error ?? "No se pudo abrir el documento fiscal.");
        return;
      }
      setSelectedDoc(data.documento);
      if (data.configuracion) setConfig(data.configuracion);
    } catch {
      notify.error("Error de conexión al cargar el documento fiscal.");
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  function handleTabChange(next: FiscalMainTab) {
    setActiveTab(next);
    setSelectedDoc(null);
    setManualEmitMode(false);
    setDerivedTarget(null);
  }

  const tabs: Array<{
    id: FiscalMainTab;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      id: "historial",
      label: "Facturas",
      icon: <ListChecks className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: "libro",
      label: "Libro de Ventas",
      icon: <BookOpen className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: "config",
      label: "Configuración",
      icon: <Settings2 className="h-4 w-4" aria-hidden="true" />,
    },
  ];

  const isInSubView =
    activeTab === "historial" && (Boolean(selectedDoc) || loadingDetail || manualEmitMode);

  return (
    <AppShell
      title="Facturación"
      subtitle="Registro con talonario autorizado · Copia Digital y Libro de Ventas"
      bcvIndicator={bcvIndicator}
      userName={userName}
      userRole={userRole}
      headerActions={
        canCreate ? (
          <Button
            variant="primary"
            size="sm"
            onClick={() => setNoteModalOpen(true)}
          >
            <FilePlus2 className="h-4 w-4" aria-hidden="true" />
            <span>Facturar Nota</span>
          </Button>
        ) : undefined
      }
    >
      {/* 3 pestañas principales limpias */}
      <div className="flex flex-wrap gap-1.5 rounded-[var(--ps-radius-lg)] bg-[var(--ps-inset)] p-1.5">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabChange(tab.id)}
              className={`inline-flex min-h-9 items-center gap-2 rounded-[var(--ps-radius-md)] px-3.5 text-xs font-semibold transition ${
                active
                  ? "bg-white text-[var(--ps-teal-800)] shadow-xs"
                  : "text-[var(--ps-text-secondary)] hover:text-[var(--ps-text)]"
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Pestaña 1: Facturas (Historial o subvista de Detalle / Emisión manual / NC / ND) */}
      {activeTab === "historial" && !isInSubView && (
        <div className="space-y-4">
          {/* Barra de filtros */}
          <Card className="p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
              <div className="sm:col-span-2 lg:col-span-4">
                <Input
                  placeholder="N° Factura, N° Control, RIF o cliente…"
                  leftIcon={<Search className="h-4 w-4" aria-hidden="true" />}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="lg:col-span-3">
                <Select
                  aria-label="Filtrar por tipo de documento"
                  value={tipoFilter}
                  onChange={(e) =>
                    setTipoFilter(e.target.value as TipoDocumentoFiscal | "ALL")
                  }
                  options={[
                    { value: "FACTURA", label: "Facturas" },
                    {
                      value: "NOTA_CREDITO",
                      label: "Devoluciones (Notas de Crédito)",
                    },
                    { value: "ALL", label: "Todos los documentos" },
                  ]}
                />
              </div>
              <div className="lg:col-span-2">
                <Select
                  aria-label="Filtrar por estado"
                  value={estadoFilter}
                  onChange={(e) =>
                    setEstadoFilter(
                      e.target.value as EstadoDocumentoFiscal | "ALL"
                    )
                  }
                  options={[
                    { value: "ALL", label: "Todos los estados" },
                    { value: "EMITIDA", label: "Emitidas" },
                    { value: "ANULADA", label: "Anuladas" },
                  ]}
                />
              </div>
              <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-3">
                <div className="min-w-0 flex-1">
                  <Input
                    type="date"
                    aria-label="Filtrar por fecha"
                    value={dateFilter}
                    onChange={(e) => setDateFilter(e.target.value)}
                  />
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  className="shrink-0"
                  onClick={() => void fetchList(1)}
                >
                  Filtrar
                </Button>
              </div>
            </div>
          </Card>

          {/* Listado en formato de tarjetas (desktop y móvil), filtrado por fecha (hoy por defecto) */}
          {loadingList ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              <Skeleton className="h-36 w-full" />
              <Skeleton className="h-36 w-full" />
              <Skeleton className="h-36 w-full" />
            </div>
          ) : listData.items.length === 0 ? (
            <Card className="p-6">
              <EmptyState
                title={
                  dateFilter
                    ? `No hay documentos fiscales el ${formatDateVe(dateFilter)}`
                    : "No hay documentos fiscales registrados"
                }
                description="Cambia la fecha en el filtro o haz clic en «Facturar Nota» para emitir una nueva factura."
                action={
                  canCreate ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setNoteModalOpen(true)}
                    >
                      <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                      <span>Facturar Nota de Entrega</span>
                    </Button>
                  ) : undefined
                }
              />
            </Card>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {listData.items.map((doc) => (
                  <Card
                    key={doc.id}
                    interactive
                    onClick={() => void openDocumentDetail(doc.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        void openDocumentDetail(doc.id);
                      }
                    }}
                    className="flex cursor-pointer flex-col justify-between gap-3 p-4 transition hover:border-[var(--ps-teal-border)] hover:shadow-md"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--ps-radius-sm)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] text-[var(--ps-teal-700)]">
                            <ReceiptText className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-[var(--ps-text)] ps-tabular">
                              {TIPO_DOCUMENTO_LABELS[doc.tipoDocumento]} N°{" "}
                              {doc.numeroDocumento}
                            </p>
                            <p className="text-[11px] text-[var(--ps-text-secondary)] ps-tabular">
                              Control {doc.numeroControl} ·{" "}
                              {formatDateVe(doc.fechaEmision)}
                            </p>
                          </div>
                        </div>
                        <Badge
                          variant={
                            doc.estado === "EMITIDA" ? "success" : "danger"
                          }
                        >
                          {doc.estado === "EMITIDA" ? "Emitida" : "Anulada"}
                        </Badge>
                      </div>

                      <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] px-3 py-2">
                        <p className="truncate text-xs font-semibold text-[var(--ps-text)]">
                          {doc.clienteNombre}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-[var(--ps-text-secondary)]">
                          <span>{doc.clienteRif}</span>
                          {doc.notaEntregaNumero && (
                            <span className="rounded-full border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/70 px-2 py-0.5 text-[10.5px] font-semibold text-[var(--ps-teal-800)]">
                              Nota N° {doc.notaEntregaNumero}
                            </span>
                          )}
                          {doc.facturaAfectadaNumero && (
                            <span className="rounded-full border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/70 px-2 py-0.5 text-[10.5px] font-semibold text-[var(--ps-teal-800)]">
                              Fact. N° {doc.facturaAfectadaNumero}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div
                      className="flex items-center justify-between gap-2 border-t border-[var(--ps-border)] pt-2.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="ps-tabular">
                        <p className="text-sm font-bold text-[var(--ps-teal-800)]">
                          {fmtBs(doc.totalBs)}
                        </p>
                        <p className="text-[11px] text-[var(--ps-text-secondary)]">
                          USD{" "}
                          {formatCentsVe(
                            parseDecimalToScaled(doc.totalRefUsdBcv, 2)
                          )}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void openDocumentDetail(doc.id)}
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Ver</span>
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>

              {listData.totalPages > 1 && (
                <Card className="p-3">
                  <Pagination
                    pagination={{
                      page: listData.page,
                      totalPages: listData.totalPages,
                      total: listData.total,
                      pageSize: listData.pageSize,
                      hasNextPage: listData.page < listData.totalPages,
                      hasPrevPage: listData.page > 1,
                    }}
                    itemLabel="documentos"
                    onPageChange={(next) => void fetchList(next)}
                  />
                </Card>
              )}
            </div>
          )}
        </div>
      )}

      {/* Subvista: Detalle e Impresión (mantiene montado el detalle al cambiar de pestaña para preservar el scroll) */}
      {activeTab === "historial" &&
        (loadingDetail && !selectedDoc ? (
          <Card className="space-y-3 p-6">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-96 w-full" />
          </Card>
        ) : selectedDoc ? (
          <div
            className={
              loadingDetail
                ? "pointer-events-none opacity-70 transition-opacity"
                : "transition-opacity"
            }
          >
            <FiscalDocumentDetail
              documento={selectedDoc}
              config={config}
              canCreate={canCreate}
              canVoid={canVoid}
              onBack={() => setSelectedDoc(null)}
              onOpenDocument={(id) => void openDocumentDetail(id)}
              onCreditNoteCreated={(created) => {
                setSelectedDoc(created);
                void fetchList(1);
                void refreshConfig();
              }}
              onVoided={(updated) => {
                setSelectedDoc(updated);
                void fetchList(page);
              }}
            />
          </div>
        ) : null)}

      {/* Subvista secundaria: Factura manual o Nota de Crédito / Débito */}
      {activeTab === "historial" && manualEmitMode && canCreate && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setManualEmitMode(false);
                setDerivedTarget(null);
              }}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Volver al historial</span>
            </Button>
          </div>
          <FiscalEmitForm
            key={
              derivedTarget
                ? `${derivedTarget.tipo}-${derivedTarget.factura.id}`
                : "manual-factura"
            }
            config={config}
            bcvIndicator={bcvIndicator}
            canEditBcvRate={userRole === "admin"}
            derivedFrom={derivedTarget}
            onCancelDerived={() => {
              setManualEmitMode(false);
              setDerivedTarget(null);
            }}
            onEmitted={(doc) => {
              setManualEmitMode(false);
              setDerivedTarget(null);
              setSelectedDoc(doc);
              void fetchList(1);
              void refreshConfig();
            }}
          />
        </div>
      )}

      {/* Pestaña 2: Libro de Ventas SENIAT */}
      {activeTab === "libro" && <FiscalLibroVentasPanel />}

      {/* Pestaña 3: Configuración y Calibrador Forma Libre */}
      {activeTab === "config" && (
        <FiscalConfigPanel
          key={`${config.proximoNumeroFactura}-${config.proximoNumeroControl}-${config.tipoContribuyente}-${config.modoPrecioCatalogo}`}
          config={config}
          canEdit={canConfig}
          onUpdated={(next) => setConfig(next)}
        />
      )}

      {/* Modal rápido de 2 clics para facturar Notas de Entrega */}
      {canCreate && (
        <FiscalNoteInvoiceModal
          open={noteModalOpen}
          config={config}
          bcvIndicator={bcvIndicator}
          onClose={() => setNoteModalOpen(false)}
          onOpenManual={() => {
            setSelectedDoc(null);
            setDerivedTarget(null);
            setManualEmitMode(true);
            setActiveTab("historial");
          }}
          onEmitted={(doc) => {
            setNoteModalOpen(false);
            setSelectedDoc(doc);
            setActiveTab("historial");
            void fetchList(1);
            void refreshConfig();
          }}
        />
      )}
    </AppShell>
  );
}
