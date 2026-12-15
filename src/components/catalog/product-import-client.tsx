"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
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
import { formatUsd } from "@/src/lib/format";
import { parseCents } from "@/src/lib/money";
import { notify } from "@/src/lib/notify";
import {
  getPriceStatusLabel,
  getPriceStatusVariant,
} from "@/src/lib/catalog/labels";
import type { PaginationMeta } from "@/src/lib/pagination";
import type {
  ImportPlanSummary,
  ImportRowAction,
  PlannedImportRow,
} from "@/src/lib/catalog/import-planner";
import type { ImportApplyReport } from "@/src/lib/catalog/import-service";

interface PreviewResponse {
  ok: true;
  fileName: string;
  sheetName: string;
  summary: ImportPlanSummary;
  action: string;
  rows: PlannedImportRow[];
  pagination: PaginationMeta;
}

interface ApplyResponse {
  ok: true;
  report: ImportApplyReport;
}

const PREVIEW_PAGE_SIZE = 20;

const ACTION_LABELS: Record<ImportRowAction, string> = {
  CREATE: "Crear",
  UPDATE: "Actualizar",
  UNCHANGED: "Sin cambios",
  DUPLICATE: "Duplicado",
  ERROR: "Error",
};

const ACTION_VARIANTS: Record<
  ImportRowAction,
  "success" | "info" | "neutral" | "warning" | "danger"
> = {
  CREATE: "success",
  UPDATE: "info",
  UNCHANGED: "neutral",
  DUPLICATE: "warning",
  ERROR: "danger",
};

const FILTER_OPTIONS = [
  { value: "ALL", label: "Todas las filas" },
  { value: "UPDATE", label: "Cambios de precio (Actualizar)" },
  { value: "CREATE", label: "Productos nuevos (Crear)" },
  { value: "DUPLICATE", label: "Duplicados en archivo" },
  { value: "ERROR", label: "Filas con error" },
  { value: "UNCHANGED", label: "Sin cambios" },
];

export interface ProductImportClientProps {
  onClose?: () => void;
  onImported?: () => void;
}

function formatOptUsd(value: string | null): string {
  if (!value) return "—";
  return formatUsd(parseCents(value));
}

export function ProductImportSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando importación de productos" className="space-y-4">
      <Skeleton rounded="full" className="h-9 w-36" />
      <Card layer={1} padding="lg" className="space-y-5">
        <div className="space-y-2">
          <Skeleton className="h-5 w-64 max-w-full" />
          <SkeletonText lines={2} className="max-w-2xl" />
        </div>
        <div className="flex min-h-56 flex-col items-center justify-center gap-3 rounded-[var(--ps-radius-lg)] border border-dashed border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-6">
          <Skeleton rounded="lg" className="h-8 w-8" />
          <div className="flex w-full flex-col items-center gap-2">
            <Skeleton className="h-4 w-64 max-w-full" />
            <Skeleton className="h-3 w-40 max-w-full" />
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Skeleton rounded="full" className="h-9 w-28" />
            <Skeleton rounded="full" className="h-9 w-48" />
          </div>
        </div>
      </Card>
    </div>
  );
}

// Carga y vista previa paginada del Excel de productos (3.6 - 3.7)
export function ProductImportClient({
  onClose,
  onImported,
}: ProductImportClientProps) {
  const router = useRouter();
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [applying, setApplying] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<PreviewResponse | null>(null);
  const [report, setReport] = React.useState<ImportApplyReport | null>(null);
  const [actionFilter, setActionFilter] = React.useState<string>("ALL");
  const [page, setPage] = React.useState<number>(1);
  const previewRequestId = React.useRef(0);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    previewRequestId.current += 1;
    setSelectedFile(file);
    setErrorMessage(null);
    setPreview(null);
    setReport(null);
    setActionFilter("ALL");
    setPage(1);
  };

  const fetchPreviewPage = async (
    file: File,
    targetPage: number,
    targetAction: string,
    options: { notifyOnSuccess?: boolean } = {}
  ) => {
    const requestId = ++previewRequestId.current;
    setLoading(true);
    setErrorMessage(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("page", String(targetPage));
      formData.append("pageSize", String(PREVIEW_PAGE_SIZE));
      formData.append("action", targetAction);

      const res = await fetch("/api/products/import/preview", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json().catch(() => null)) as
        | PreviewResponse
        | { error?: string }
        | null;

      if (requestId !== previewRequestId.current) return;

      if (!res.ok || !data || !("ok" in data)) {
        const msg =
          data && "error" in data && data.error
            ? data.error
            : "No se pudo analizar el archivo Excel.";
        setErrorMessage(msg);
        setPreview(null);
        notify.error(msg);
        return;
      }

      setPreview(data);
      setReport(null);
      setActionFilter(data.action);
      setPage(data.pagination.page);
      if (options.notifyOnSuccess) {
        notify.success(
          `Vista previa lista: ${data.summary.totalRows} filas analizadas`
        );
      }
    } catch {
      if (requestId === previewRequestId.current) {
        setErrorMessage("Error de conexión al analizar el archivo.");
      }
    } finally {
      if (requestId === previewRequestId.current) {
        setLoading(false);
      }
    }
  };

  const handleGeneratePreview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setErrorMessage("Selecciona un archivo .xlsx primero.");
      return;
    }

    await fetchPreviewPage(selectedFile, 1, "ALL", { notifyOnSuccess: true });
  };

  const handleApplyImport = async () => {
    if (!selectedFile) return;
    setApplying(true);
    setErrorMessage(null);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const res = await fetch("/api/products/import/apply", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json().catch(() => null)) as
        | ApplyResponse
        | { error?: string }
        | null;

      if (!res.ok || !data || !("ok" in data)) {
        const msg =
          data && "error" in data && data.error
            ? data.error
            : "No se pudo aplicar la importación.";
        setErrorMessage(msg);
        notify.error(msg);
        return;
      }

      setReport(data.report);
      setPreview(null);
      notify.success(
        `Importación completada: ${data.report.created} creados, ${data.report.updated} actualizados`
      );
      if (onImported) onImported();
      else router.refresh();
    } catch {
      setErrorMessage("Error de conexión al aplicar la importación.");
    } finally {
      setApplying(false);
    }
  };

  const previewRows = preview?.rows ?? [];
  const totalFiltered = preview?.pagination.total ?? 0;
  const totalPages = Math.max(1, preview?.pagination.totalPages ?? 1);
  const safePage = preview?.pagination.page ?? page;

  const handleActionFilterChange = (nextAction: string) => {
    setActionFilter(nextAction);
    if (selectedFile) {
      void fetchPreviewPage(selectedFile, 1, nextAction);
    }
  };

  const handlePageChange = (nextPage: number) => {
    if (!selectedFile || loading) return;
    void fetchPreviewPage(selectedFile, nextPage, actionFilter);
  };

  const columns: Array<DataTableColumn<PlannedImportRow>> = React.useMemo(
    () => [
      {
        key: "rowNumber",
        header: "Fila",
        cellClassName: "ps-tabular text-xs text-[var(--ps-text-secondary)]",
        render: (row) => `#${row.rowNumber}`,
      },
      {
        key: "action",
        header: "Acción",
        render: (row) => (
          <Badge variant={ACTION_VARIANTS[row.action]}>
            {ACTION_LABELS[row.action]}
          </Badge>
        ),
      },
      {
        key: "product",
        header: "Producto / Categoría",
        render: (row) => (
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-[var(--ps-text)]">
              {row.description || "—"}
            </p>
            <p className="text-xs text-[var(--ps-text-secondary)]">
              {row.categoryName || "—"}
            </p>
            {row.reason ? (
              <p className="text-xs font-medium text-[var(--ps-danger-text)]">
                {row.reason}
              </p>
            ) : null}
          </div>
        ),
      },
      {
        key: "priceDivisas",
        header: "PVP Divisas",
        align: "right",
        cellClassName: "ps-tabular whitespace-nowrap text-xs",
        render: (row) =>
          row.priceDiff?.divisasChanged ? (
            <span className="font-semibold text-[var(--ps-accent)]">
              {formatOptUsd(row.priceDiff.previousDivisas)} →{" "}
              {formatOptUsd(row.priceDiff.nextDivisas)}
            </span>
          ) : (
            formatOptUsd(row.priceDivisas)
          ),
      },
      {
        key: "priceReferencial",
        header: "PVP Referencial",
        align: "right",
        cellClassName: "ps-tabular whitespace-nowrap text-xs",
        render: (row) =>
          row.priceDiff?.referencialChanged ? (
            <span className="font-semibold text-[var(--ps-accent)]">
              {formatOptUsd(row.priceDiff.previousReferencial)} →{" "}
              {formatOptUsd(row.priceDiff.nextReferencial)}
            </span>
          ) : (
            formatOptUsd(row.priceReferencial)
          ),
      },
      {
        key: "priceReferencialForaneo",
        header: "Ref. Foráneo",
        align: "right",
        cellClassName: "ps-tabular whitespace-nowrap text-xs",
        render: (row) =>
          row.priceDiff?.foraneoChanged ? (
            <span className="font-semibold text-indigo-700">
              {formatOptUsd(row.priceDiff.previousForaneo)} →{" "}
              {formatOptUsd(row.priceDiff.nextForaneo)}
            </span>
          ) : (
            formatOptUsd(row.priceReferencialForaneo)
          ),
      },
      {
        key: "priceStatus",
        header: "Precio",
        render: (row) =>
          row.action === "ERROR" ? (
            <span className="text-xs text-[var(--ps-text-secondary)]">—</span>
          ) : (
            <Badge variant={getPriceStatusVariant(row.priceStatus)}>
              {getPriceStatusLabel(row.priceStatus)}
            </Badge>
          ),
      },
    ],
    []
  );

  return (
    <div className="space-y-4">
      {!onClose ? (
        <Link
          href="/productos"
          className="ps-pressable inline-flex items-center gap-1.5 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white px-3.5 py-2 text-xs font-medium text-[var(--ps-text)] shadow-xs transition hover:bg-[var(--ps-surface-subtle)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Volver al catálogo
        </Link>
      ) : null}

      <Card layer={1} padding="lg" className="space-y-5">
        <div className="space-y-1">
          <p className="text-xs text-[var(--ps-text-secondary)]">
            Estructura esperada: N°, Categoría / Marca, Descripción, PVP Divisas
            ($) y PVP Bs ($). Máximo 5 MB y 5.000 filas.
          </p>
        </div>

        <form onSubmit={handleGeneratePreview} className="space-y-4">
          <div className="flex flex-col items-center justify-center gap-3 rounded-[var(--ps-radius-lg)] border border-dashed border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-6 text-center">
            <FileSpreadsheet
              className="h-8 w-8 text-[var(--ps-green-700)]"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="text-sm font-medium text-[var(--ps-text)]">
                {selectedFile
                  ? selectedFile.name
                  : "Selecciona tu archivo Lista_de_Precios.xlsx"}
              </p>
              <p className="text-xs text-[var(--ps-text-secondary)]">
                {selectedFile
                  ? `${(selectedFile.size / 1024).toFixed(1)} KB`
                  : "Solo archivos .xlsx hasta 5 MB"}
              </p>
            </div>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={handleFileChange}
              className="sr-only"
              id="excel-file-input"
            />
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => inputRef.current?.click()}
              >
                Elegir archivo
              </Button>
              <Button
                type="submit"
                size="sm"
                loading={loading}
                disabled={!selectedFile}
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                Analizar y ver vista previa
              </Button>
            </div>
          </div>

          {errorMessage ? (
            <div className="flex items-start gap-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-danger-border)] bg-[var(--ps-danger-bg)] p-3 text-xs text-[var(--ps-danger-text)]">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{errorMessage}</span>
            </div>
          ) : null}
        </form>
      </Card>

      {preview ? (
        <Card layer={1} padding="lg" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[var(--ps-text)]">
                Vista previa de importación · {preview.sheetName}
              </h3>
              <p className="text-xs text-[var(--ps-text-secondary)]">
                {preview.summary.totalRows} filas analizadas. Revisa los cambios
                detectados antes de confirmar.
              </p>
            </div>
            <div className="w-full sm:w-64">
              <Select
                label="Filtrar filas"
                value={actionFilter}
                disabled={loading}
                onChange={(e) => handleActionFilterChange(e.target.value)}
                options={FILTER_OPTIONS}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            <div className="ps-layer-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] p-3">
              <p className="text-xs text-[var(--ps-text-secondary)]">A crear</p>
              <p className="ps-tabular mt-1 text-xl font-semibold text-[var(--ps-green-700)]">
                {preview.summary.toCreate}
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--ps-text-secondary)]">
                {preview.summary.createCompleto} comp ·{" "}
                {preview.summary.createIncompleto} inc ·{" "}
                {preview.summary.createSinPrecio} s/p
              </p>
            </div>
            <div className="ps-layer-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] p-3">
              <p className="text-xs text-[var(--ps-text-secondary)]">
                A actualizar
              </p>
              <p className="ps-tabular mt-1 text-xl font-semibold text-[var(--ps-accent)]">
                {preview.summary.toUpdate}
              </p>
            </div>
            <div className="ps-layer-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] p-3">
              <p className="text-xs text-[var(--ps-text-secondary)]">
                Sin cambios
              </p>
              <p className="ps-tabular mt-1 text-xl font-semibold text-[var(--ps-text)]">
                {preview.summary.unchanged}
              </p>
            </div>
            <div className="ps-layer-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] p-3">
              <p className="text-xs text-[var(--ps-text-secondary)]">
                Duplicados
              </p>
              <p className="ps-tabular mt-1 text-xl font-semibold text-[var(--ps-warning-text)]">
                {preview.summary.duplicates}
              </p>
            </div>
            <div className="ps-layer-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] p-3">
              <p className="text-xs text-[var(--ps-text-secondary)]">Errores</p>
              <p className="ps-tabular mt-1 text-xl font-semibold text-[var(--ps-danger-text)]">
                {preview.summary.errors}
              </p>
            </div>
          </div>

          <DataTable
            data={previewRows}
            columns={columns}
            keyExtractor={(row) => `${row.rowNumber}-${row.action}`}
            emptyTitle="Sin filas para este filtro"
            emptyDescription="Cambia el filtro para revisar otras filas del archivo."
            renderMobileCard={(row) => (
              <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="ps-tabular text-[11px] text-[var(--ps-text-secondary)]">
                      Fila #{row.rowNumber} · {row.categoryName || "—"}
                    </span>
                    <p className="text-sm font-semibold text-[var(--ps-text)]">
                      {row.description || "—"}
                    </p>
                  </div>
                  <Badge variant={ACTION_VARIANTS[row.action]}>
                    {ACTION_LABELS[row.action]}
                  </Badge>
                </div>
                {row.reason ? (
                  <p className="mt-1.5 text-xs font-medium text-[var(--ps-danger-text)]">
                    {row.reason}
                  </p>
                ) : (
                  <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-[var(--ps-border)] pt-2 text-xs">
                    <div>
                      <span className="block text-[var(--ps-text-secondary)]">
                        PVP Divisas
                      </span>
                      <span className="ps-tabular font-semibold">
                        {row.priceDiff?.divisasChanged
                          ? `${formatOptUsd(row.priceDiff.previousDivisas)} → ${formatOptUsd(row.priceDiff.nextDivisas)}`
                          : formatOptUsd(row.priceDivisas)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block text-[var(--ps-text-secondary)]">
                        PVP Referencial
                      </span>
                      <span className="ps-tabular font-semibold">
                        {row.priceDiff?.referencialChanged
                          ? `${formatOptUsd(row.priceDiff.previousReferencial)} → ${formatOptUsd(row.priceDiff.nextReferencial)}`
                          : formatOptUsd(row.priceReferencial)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ps-border)] pt-3 text-xs text-[var(--ps-text-secondary)]">
            <span className="ps-tabular">
              Mostrando {previewRows.length} de {totalFiltered} filas ·
              Página {safePage} de {totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                disabled={loading || safePage <= 1}
                onClick={() => handlePageChange(Math.max(1, safePage - 1))}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Anterior
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={loading || safePage >= totalPages}
                onClick={() =>
                  handlePageChange(Math.min(totalPages, safePage + 1))
                }
              >
                Siguiente
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--ps-border)] pt-4">
            <Button
              variant="ghost"
              size="sm"
              disabled={applying}
              onClick={() => {
                setPreview(null);
                setSelectedFile(null);
              }}
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              loading={applying}
              onClick={() => void handleApplyImport()}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Confirmar e importar
            </Button>
          </div>
        </Card>
      ) : null}

      {report ? (
        <Card layer={1} padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[var(--ps-green-700)]">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              <h3 className="text-base font-semibold text-[var(--ps-text)]">
                Importación finalizada
              </h3>
            </div>
            <Badge variant="success">{report.fileName}</Badge>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="ps-layer-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] p-3">
              <p className="text-xs text-[var(--ps-text-secondary)]">Creados</p>
              <p className="ps-tabular mt-1 text-xl font-semibold text-[var(--ps-green-700)]">
                {report.created}
              </p>
              <p className="text-[11px] text-[var(--ps-text-secondary)]">
                {report.categoriesCreated} categorías nuevas
              </p>
            </div>
            <div className="ps-layer-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] p-3">
              <p className="text-xs text-[var(--ps-text-secondary)]">
                Actualizados
              </p>
              <p className="ps-tabular mt-1 text-xl font-semibold text-[var(--ps-accent)]">
                {report.updated}
              </p>
            </div>
            <div className="ps-layer-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] p-3">
              <p className="text-xs text-[var(--ps-text-secondary)]">Omitidos</p>
              <p className="ps-tabular mt-1 text-xl font-semibold text-[var(--ps-text)]">
                {report.omitted}
              </p>
              <p className="text-[11px] text-[var(--ps-text-secondary)]">
                {report.unchanged} sin cambios · {report.duplicates} dup.
              </p>
            </div>
            <div className="ps-layer-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] p-3">
              <p className="text-xs text-[var(--ps-text-secondary)]">Errores</p>
              <p className="ps-tabular mt-1 text-xl font-semibold text-[var(--ps-danger-text)]">
                {report.errors}
              </p>
            </div>
          </div>

          {report.issues.length > 0 ? (
            <div className="space-y-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-3.5">
              <p className="text-xs font-semibold text-[var(--ps-text)]">
                Detalle de duplicados y errores ({report.issues.length})
              </p>
              <ul className="max-h-48 space-y-1 overflow-y-auto text-xs text-[var(--ps-text-secondary)]">
                {report.issues.map((issue) => (
                  <li key={`${issue.rowNumber}-${issue.type}`}>
                    <span className="ps-tabular font-semibold text-[var(--ps-text)]">
                      Fila #{issue.rowNumber}
                    </span>{" "}
                    ({issue.type === "DUPLICATE" ? "Duplicado" : "Error"}):{" "}
                    {issue.description || issue.categoryName || "Sin datos"} —{" "}
                    {issue.reason}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setReport(null);
                setSelectedFile(null);
              }}
            >
              Importar otro archivo
            </Button>
            {onClose ? (
              <Button variant="outline" size="sm" onClick={onClose}>
                Cerrar
              </Button>
            ) : (
              <Link
                href="/productos"
                className="ps-pressable inline-flex min-h-9 items-center justify-center rounded-[var(--ps-radius-md)] bg-[var(--ps-green-700)] px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--ps-green-800)]"
              >
                Ver catálogo de productos
              </Link>
            )}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
