"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Upload,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  DataTable,
  Select,
  Skeleton,
  SkeletonText,
  type DataTableColumn,
} from "@/src/components/ui";
import { formatPhoneDisplay } from "@/src/lib/clients/normalize";
import { notify } from "@/src/lib/notify";
import type { PaginationMeta } from "@/src/lib/pagination";
import type {
  ClientImportPlanSummary,
  ClientImportRowAction,
  PlannedClientImportRow,
} from "@/src/lib/clients/import-planner";
import type { ClientImportApplyReport } from "@/src/lib/clients/import-service";

interface PreviewResponse {
  ok: true;
  fileName: string;
  sheetName: string;
  summary: ClientImportPlanSummary;
  action: string;
  rows: PlannedClientImportRow[];
  pagination: PaginationMeta;
}

interface ApplyResponse {
  ok: true;
  report: ClientImportApplyReport;
}

const PREVIEW_PAGE_SIZE = 20;

const ACTION_LABELS: Record<ClientImportRowAction, string> = {
  CREATE: "Crear",
  DUPLICATE: "Duplicado",
  ERROR: "Error",
};

const ACTION_VARIANTS: Record<
  ClientImportRowAction,
  "success" | "warning" | "danger"
> = {
  CREATE: "success",
  DUPLICATE: "warning",
  ERROR: "danger",
};

const FILTER_OPTIONS = [
  { value: "ALL", label: "Todas las filas" },
  { value: "CREATE", label: "Nuevos (Crear)" },
  { value: "DUPLICATE", label: "Duplicados (Omitir)" },
  { value: "ERROR", label: "Con errores (Omitir)" },
];

export function ClientImportSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Cargando importador de clientes">
      <Card layer={1} padding="lg" className="space-y-4">
        <Skeleton className="h-6 w-64" />
        <SkeletonText lines={2} />
        <Skeleton className="h-28 w-full" />
      </Card>
    </div>
  );
}

// Importador de clientes desde Excel con vista previa paginada en servidor y reporte final (4.6)
export interface ClientImportClientProps {
  inModal?: boolean;
  onClose?: () => void;
  onImported?: () => void;
}

export function ClientImportClient({
  inModal = false,
  onClose,
  onImported,
}: ClientImportClientProps = {}) {
  const router = useRouter();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [loadingPreview, setLoadingPreview] = React.useState(false);
  const [applying, setApplying] = React.useState(false);
  const [actionFilter, setActionFilter] = React.useState("ALL");
  const [preview, setPreview] = React.useState<PreviewResponse | null>(null);
  const [report, setReport] = React.useState<ClientImportApplyReport | null>(
    null
  );

  async function fetchPreview(file: File, page: number, action: string) {
    setLoadingPreview(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("page", String(page));
      formData.append("pageSize", String(PREVIEW_PAGE_SIZE));
      formData.append("action", action);

      const res = await fetch("/api/clients/import/preview", {
        method: "POST",
        body: formData,
      });

      const data = (await res.json().catch(() => null)) as
        | PreviewResponse
        | { error?: string }
        | null;

      if (!res.ok || !data || !("ok" in data)) {
        const message =
          data && "error" in data && data.error
            ? data.error
            : "No se pudo analizar el archivo Excel.";
        notify.error(message);
        return;
      }

      setPreview(data);
      setReport(null);
    } catch {
      notify.error("Error de conexión al analizar el archivo Excel.");
    } finally {
      setLoadingPreview(false);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
    setPreview(null);
    setReport(null);
    setActionFilter("ALL");
    if (file) {
      void fetchPreview(file, 1, "ALL");
    }
  }

  async function handleApplyImport() {
    if (!selectedFile || !preview || preview.summary.create === 0) return;

    setApplying(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const res = await fetch("/api/clients/import/apply", {
        method: "POST",
        body: formData,
      });

      const data = (await res.json().catch(() => null)) as
        | ApplyResponse
        | { error?: string }
        | null;

      if (!res.ok || !data || !("ok" in data)) {
        const message =
          data && "error" in data && data.error
            ? data.error
            : "No se pudo aplicar la importación de clientes.";
        notify.error(message);
        return;
      }

      setReport(data.report);
      notify.success(
        `Importación completada: ${data.report.createdCount} clientes creados`
      );
      onImported?.();
      if (inModal) onClose?.();
      router.refresh();
    } catch {
      notify.error("Error de conexión al importar clientes.");
    } finally {
      setApplying(false);
    }
  }

  const columns: Array<DataTableColumn<PlannedClientImportRow>> = [
    {
      key: "rowNumber",
      header: "Fila",
      cellClassName: "whitespace-nowrap tabular-nums text-slate-500",
      render: (row) => <span>#{row.rowNumber}</span>,
    },
    {
      key: "action",
      header: "Resultado",
      cellClassName: "whitespace-nowrap",
      render: (row) => (
        <Badge variant={ACTION_VARIANTS[row.action]}>
          {ACTION_LABELS[row.action]}
        </Badge>
      ),
    },
    {
      key: "name",
      header: "Cliente",
      render: (row) => (
        <div className="min-w-0">
          <p className="font-medium text-slate-900">{row.name}</p>
          <p className="mt-0.5 text-xs text-slate-500">{row.message}</p>
        </div>
      ),
    },
    {
      key: "rif",
      header: "RIF / Documento",
      cellClassName: "whitespace-nowrap tabular-nums",
      render: (row) => <span className="font-medium text-slate-800">{row.rif}</span>,
    },
    {
      key: "phone",
      header: "Teléfono",
      cellClassName: "whitespace-nowrap tabular-nums",
      render: (row) => (
        <span className="text-slate-700">
          {row.action === "CREATE"
            ? formatPhoneDisplay(row.phone)
            : row.phone ?? "—"}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {!inModal ? (
        <Link
          href="/clientes"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors"
        >
          ← Volver al directorio de clientes
        </Link>
      ) : null}

      <Card layer={1} padding="lg" className="space-y-4">
        <div className="ps-inset rounded-2xl border border-dashed border-slate-300/80 p-5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB]">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {selectedFile
                    ? selectedFile.name
                    : "Ningún archivo seleccionado"}
                </p>
                <p className="text-xs text-slate-500">
                  {selectedFile
                    ? `${(selectedFile.size / 1024).toFixed(1)} KB`
                    : "Formato permitido: .xlsx"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={loadingPreview || applying}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="h-4 w-4" />
                {selectedFile ? "Cambiar archivo" : "Seleccionar Excel"}
              </Button>

              {preview && preview.summary.create > 0 && !report ? (
                <Button
                  type="button"
                  variant="primary"
                  disabled={loadingPreview || applying}
                  onClick={handleApplyImport}
                >
                  {applying
                    ? "Importando…"
                    : `Importar ${preview.summary.create} clientes`}
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      </Card>

      {loadingPreview ? (
        <Card layer={1} padding="lg" className="space-y-4">
          <Skeleton className="h-5 w-52" />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
          <Skeleton className="h-56 w-full" />
        </Card>
      ) : null}

      {report ? (
        <Card layer={1} padding="lg" className="space-y-4">
          <div className="flex items-center gap-2.5 text-emerald-700">
            <CheckCircle2 className="h-5 w-5" />
            <h3 className="text-base font-bold">Importación finalizada</h3>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="ps-inset rounded-2xl p-4">
              <p className="text-xs text-slate-500">Clientes creados</p>
              <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
                {report.createdCount}
              </p>
            </div>
            <div className="ps-inset rounded-2xl p-4">
              <p className="text-xs text-slate-500">Duplicados omitidos</p>
              <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">
                {report.duplicatesSkipped}
              </p>
            </div>
            <div className="ps-inset rounded-2xl p-4">
              <p className="text-xs text-slate-500">Filas con error omitidas</p>
              <p className="mt-1 text-2xl font-bold text-rose-700 tabular-nums">
                {report.errorsSkipped}
              </p>
            </div>
          </div>
          <div className="flex justify-end">
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                if (onClose) {
                  onClose();
                } else {
                  router.push("/clientes");
                }
              }}
              className="ps-pressable inline-flex items-center gap-2 rounded-[var(--ps-radius-md)] bg-[#2563EB] px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700"
            >
              Ir al directorio de clientes
            </Button>
          </div>
        </Card>
      ) : null}

      {preview && !loadingPreview ? (
        <Card layer={1} padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Vista previa ({preview.sheetName})
              </h3>
              <p className="text-xs text-slate-500">
                Total analizado: {preview.summary.total} filas
              </p>
            </div>

            <div className="w-full sm:w-64">
              <Select
                label="Filtrar por resultado"
                value={actionFilter}
                onChange={(e) => {
                  const next = e.target.value;
                  setActionFilter(next);
                  if (selectedFile) {
                    void fetchPreview(selectedFile, 1, next);
                  }
                }}
                options={FILTER_OPTIONS}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="ps-inset rounded-2xl p-3.5">
              <p className="text-xs text-slate-500">Total filas</p>
              <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                {preview.summary.total}
              </p>
            </div>
            <div className="ps-inset rounded-2xl p-3.5">
              <p className="text-xs text-slate-500">Nuevos válidos</p>
              <p className="mt-1 text-xl font-bold text-emerald-700 tabular-nums">
                {preview.summary.create}
              </p>
            </div>
            <div className="ps-inset rounded-2xl p-3.5">
              <p className="text-xs text-slate-500">Duplicados</p>
              <p className="mt-1 text-xl font-bold text-amber-700 tabular-nums">
                {preview.summary.duplicate}
              </p>
            </div>
            <div className="ps-inset rounded-2xl p-3.5">
              <p className="text-xs text-slate-500">Con error</p>
              <p className="mt-1 text-xl font-bold text-rose-700 tabular-nums">
                {preview.summary.error}
              </p>
            </div>
          </div>

          {preview.summary.error > 0 ? (
            <div className="flex items-start gap-2 rounded-2xl bg-amber-50/90 p-3 text-xs text-amber-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Las filas con error o duplicadas se omitirán automáticamente al
                importar; solo se crearán los {preview.summary.create} clientes
                válidos nuevos.
              </span>
            </div>
          ) : null}

          <DataTable
            data={preview.rows}
            columns={columns}
            keyExtractor={(row) => `${row.rowNumber}-${row.rif}`}
            stripedRows
            comfortableRows
            emptyTitle="Sin filas para este filtro"
            emptyDescription="Cambia el filtro superior para ver otras filas."
            renderMobileCard={(row) => (
              <div className="space-y-2 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500 tabular-nums">
                      Fila #{row.rowNumber} · {row.rif}
                    </p>
                    <p className="font-semibold text-slate-900">{row.name}</p>
                  </div>
                  <Badge variant={ACTION_VARIANTS[row.action]}>
                    {ACTION_LABELS[row.action]}
                  </Badge>
                </div>
                <p className="text-xs text-slate-600">{row.message}</p>
              </div>
            )}
          />

          {preview.pagination.totalPages > 1 ? (
            <div className="flex items-center justify-between gap-3 pt-2 text-xs text-slate-600">
              <span className="tabular-nums">
                Página {preview.pagination.page} de{" "}
                {preview.pagination.totalPages} ({preview.pagination.total}{" "}
                filas)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={!preview.pagination.hasPrevPage || loadingPreview}
                  onClick={() => {
                    if (selectedFile) {
                      void fetchPreview(
                        selectedFile,
                        preview.pagination.page - 1,
                        actionFilter
                      );
                    }
                  }}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Anterior
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!preview.pagination.hasNextPage || loadingPreview}
                  onClick={() => {
                    if (selectedFile) {
                      void fetchPreview(
                        selectedFile,
                        preview.pagination.page + 1,
                        actionFilter
                      );
                    }
                  }}
                >
                  Siguiente
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}
