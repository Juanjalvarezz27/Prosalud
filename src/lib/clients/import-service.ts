import { prisma } from "@/src/lib/prisma";
import { buildPaginatedResult, type PaginatedResult } from "@/src/lib/pagination";
import { readClientsExcelBuffer, type RawExcelClientRow } from "./excel-reader";
import {
  planClientsImport,
  type ClientImportPlan,
  type ClientImportPlanSummary,
  type ClientImportRowAction,
  type PlannedClientImportRow,
} from "./import-planner";
import { validateClientInput } from "./validation";

export interface ClientImportPreviewResult {
  fileName: string;
  sheetName: string;
  plan: ClientImportPlan;
}

export interface ClientImportApplyReport {
  fileName: string;
  sheetName: string;
  summary: ClientImportPlanSummary;
  createdCount: number;
  duplicatesSkipped: number;
  errorsSkipped: number;
}

export type ClientImportPreviewResponse =
  | { ok: true; data: ClientImportPreviewResult }
  | { ok: false; error: string; status: number };

export type ClientImportApplyResponse =
  | { ok: true; report: ClientImportApplyReport }
  | { ok: false; error: string; status: number };

function extractCandidateRifs(rawRows: RawExcelClientRow[]): string[] {
  const seen = new Set<string>();
  for (const row of rawRows) {
    const validated = validateClientInput({
      name: row.rawName == null ? "" : String(row.rawName).trim(),
      rif: row.rawRif == null ? "" : String(row.rawRif).trim(),
      address: null,
      phone: null,
    });
    if (validated.ok) {
      seen.add(validated.data.normalizedRif);
    }
  }
  return Array.from(seen);
}

async function loadExistingClientsByRif(candidateRifs: string[]) {
  if (candidateRifs.length === 0) {
    return new Map<string, { name: string; rif: string }>();
  }

  const rows = await prisma.client.findMany({
    where: { normalizedRif: { in: candidateRifs } },
    select: {
      normalizedRif: true,
      name: true,
      rif: true,
    },
  });

  const map = new Map<string, { name: string; rif: string }>();
  for (const row of rows) {
    map.set(row.normalizedRif, { name: row.name, rif: row.rif });
  }
  return map;
}

export async function previewClientsImportFromBuffer(
  buffer: Buffer,
  fileName?: string
): Promise<ClientImportPreviewResponse> {
  const parsed = await readClientsExcelBuffer(buffer, fileName);
  if (!parsed.ok) {
    return parsed;
  }

  const candidateRifs = extractCandidateRifs(parsed.data.rows);
  const existingMap = await loadExistingClientsByRif(candidateRifs);
  const plan = planClientsImport(parsed.data.rows, existingMap);

  return {
    ok: true,
    data: {
      fileName: fileName ?? "clientes.xlsx",
      sheetName: parsed.data.sheetName,
      plan,
    },
  };
}

export function paginateClientImportRows(
  rows: PlannedClientImportRow[],
  options: {
    page: number;
    pageSize: number;
    action?: string;
  }
): PaginatedResult<PlannedClientImportRow> {
  const safePageSize = Math.min(Math.max(1, options.pageSize), 100);
  const validActions = new Set<ClientImportRowAction>([
    "CREATE",
    "DUPLICATE",
    "ERROR",
  ]);
  const filtered =
    options.action && validActions.has(options.action as ClientImportRowAction)
      ? rows.filter((r) => r.action === options.action)
      : rows;

  const total = filtered.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / safePageSize);
  const safePage =
    totalPages === 0 ? 1 : Math.min(Math.max(1, options.page), totalPages);
  const start = (safePage - 1) * safePageSize;

  return buildPaginatedResult({
    items: filtered.slice(start, start + safePageSize),
    total,
    page: safePage,
    pageSize: safePageSize,
  });
}

// Aplica la importación de clientes válidos en lote (4.6)
export async function applyClientsImportFromBuffer(params: {
  buffer: Buffer;
  fileName?: string;
  createdById: string;
}): Promise<ClientImportApplyResponse> {
  const preview = await previewClientsImportFromBuffer(
    params.buffer,
    params.fileName
  );
  if (!preview.ok) {
    return preview;
  }

  const { fileName, sheetName, plan } = preview.data;
  const toCreate = plan.rows.filter(
    (row): row is PlannedClientImportRow & { normalizedRif: string } =>
      row.action === "CREATE" && Boolean(row.normalizedRif)
  );

  if (toCreate.length === 0) {
    return {
      ok: false,
      error:
        "No hay clientes nuevos válidos para importar (todos están duplicados o tienen errores).",
      status: 400,
    };
  }

  const CREATE_BATCH_SIZE = 1_000;
  let createdCount = 0;
  for (let i = 0; i < toCreate.length; i += CREATE_BATCH_SIZE) {
    const batch = toCreate.slice(i, i + CREATE_BATCH_SIZE);
    const created = await prisma.client.createMany({
      data: batch.map((row) => ({
        name: row.name,
        rif: row.rif,
        normalizedRif: row.normalizedRif,
        address: row.address,
        phone: row.phone,
        isActive: true,
        createdById: params.createdById,
      })),
      skipDuplicates: true,
    });
    createdCount += created.count;
  }

  const concurrentDuplicates = Math.max(0, toCreate.length - createdCount);

  return {
    ok: true,
    report: {
      fileName,
      sheetName,
      summary: plan.summary,
      createdCount,
      duplicatesSkipped: plan.summary.duplicate + concurrentDuplicates,
      errorsSkipped: plan.summary.error,
    },
  };
}
