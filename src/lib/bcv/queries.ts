import * as React from "react";
import { after, connection } from "next/server";
import type { BcvRateSource, Prisma } from "@/src/generated/prisma/client";
import { prisma } from "@/src/lib/prisma";
import {
  buildPaginatedResult,
  getPrismaPagination,
  getSearchParam,
  parsePaginationParams,
  type PaginatedResult,
  type RawSearchParams,
} from "@/src/lib/pagination";
import { buildBcvIndicatorData, type BcvIndicatorData } from "./labels";
import { ensureFreshBcvRate, getActiveBcvRate } from "./service";

export interface BcvRateHistoryItem {
  id: string;
  value: string;
  effectiveDate: string;
  source: BcvRateSource;
  createdById: string | null;
  createdByName: string | null;
  createdAt: string;
}

export interface BcvRateListResponse extends PaginatedResult<BcvRateHistoryItem> {
  filters: {
    q: string;
    source: string;
  };
}

const VALID_SOURCES = new Set<BcvRateSource>([
  "PRIMARY_API",
  "FALLBACK_API",
  "MANUAL",
]);

// Obtiene el indicador global de tasa BCV desde BD sin bloquear el SSR (D1, deduplicado por request)
export const getBcvIndicatorData = React.cache(
  async (sync = true): Promise<BcvIndicatorData> => {
    await connection();
    const now = new Date();
    const active = await getActiveBcvRate(now);

    // Solo sincroniza en segundo plano si falta la tasa vigente o está desactualizada
    if (sync && (!active || active.isOutdated)) {
      try {
        after(async () => {
          await ensureFreshBcvRate(new Date()).catch(() => {});
        });
      } catch {
        // Fuera de contexto de request de Next.js (p. ej. scripts/tests)
      }
    }

    return buildBcvIndicatorData(active, now);
  }
);

// Consulta paginada en servidor del historial inmutable de tasas BCV (2.7)
export async function listBcvRatesPaginated(
  searchParams?: RawSearchParams
): Promise<BcvRateListResponse> {
  const { page, pageSize, q } = parsePaginationParams(searchParams, {
    defaultPageSize: 20,
  });

  const sourceParam = getSearchParam(searchParams, "source").toUpperCase();
  const where: Prisma.BcvRateWhereInput = {};

  if (q) {
    const orFilters: Prisma.BcvRateWhereInput[] = [
      { effectiveDate: { contains: q, mode: "insensitive" } },
      { createdBy: { name: { contains: q, mode: "insensitive" } } },
    ];

    // Permite buscar también por valor numérico exacto o parcial ingresado con coma o punto
    const normalizedNumeric = q.replace(",", ".");
    if (/^\d+(\.\d+)?$/.test(normalizedNumeric)) {
      orFilters.push({ value: normalizedNumeric });
    }

    where.OR = orFilters;
  }

  if (VALID_SOURCES.has(sourceParam as BcvRateSource)) {
    where.source = sourceParam as BcvRateSource;
  }

  const { skip, take } = getPrismaPagination({ page, pageSize });

  const [rows, total] = await Promise.all([
    prisma.bcvRate.findMany({
      where,
      skip,
      take,
      orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }, { id: "asc" }],
      include: {
        createdBy: { select: { name: true } },
      },
    }),
    prisma.bcvRate.count({ where }),
  ]);

  const paginated = buildPaginatedResult({
    items: rows.map((row) => ({
      id: row.id,
      value: row.value.toString(),
      effectiveDate: row.effectiveDate,
      source: row.source,
      createdById: row.createdById,
      createdByName: row.createdBy?.name ?? null,
      createdAt: row.createdAt.toISOString(),
    })),
    total,
    page,
    pageSize,
  });

  return {
    ...paginated,
    filters: {
      q,
      source: VALID_SOURCES.has(sourceParam as BcvRateSource) ? sourceParam : "",
    },
  };
}
