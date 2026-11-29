import { prisma } from "@/src/lib/prisma";
import type { Prisma } from "@/src/generated/prisma/client";
import {
  buildPaginatedResult,
  getPrismaPagination,
  getSearchParam,
  parsePaginationParams,
  type PaginatedResult,
  type RawSearchParams,
} from "@/src/lib/pagination";

export interface AuditLogItem {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  detail: string;
  actorName: string;
  createdAt: string;
}

export interface AuditListResponse extends PaginatedResult<AuditLogItem> {
  filters: {
    q: string;
    action: string;
  };
}

// Consulta paginada en servidor del registro de auditoría (solo ADMIN)
export async function listAuditLogsPaginated(
  searchParams?: RawSearchParams
): Promise<AuditListResponse> {
  const { page, pageSize, q } = parsePaginationParams(searchParams, {
    defaultPageSize: 20,
  });

  const actionParam = getSearchParam(searchParams, "action").toUpperCase();
  const where: Prisma.AuditLogWhereInput = {};

  if (q) {
    where.OR = [
      { detail: { contains: q, mode: "insensitive" } },
      { actorName: { contains: q, mode: "insensitive" } },
    ];
  }

  if (actionParam) {
    where.action = actionParam;
  }

  const { skip, take } = getPrismaPagination({ page, pageSize });

  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      skip,
      take,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      select: {
        id: true,
        action: true,
        entity: true,
        entityId: true,
        detail: true,
        actorName: true,
        createdAt: true,
      },
    }),
    prisma.auditLog.count({ where }),
  ]);

  const paginated = buildPaginatedResult({
    items: rows.map((row) => ({
      ...row,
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
      action: actionParam,
    },
  };
}
