import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../prisma.ts";
import {
  buildPaginatedResult,
  getPrismaPagination,
  parsePaginationParams,
  type PaginatedResult,
  type RawSearchParams,
} from "../pagination.ts";
import { normalizeRifSearchKey } from "./normalize.ts";

export interface ClientListItem {
  id: string;
  name: string;
  rif: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ClientDetailItem extends ClientListItem {
  createdByName: string | null;
}

export interface ClientListResponse extends PaginatedResult<ClientListItem> {
  filters: {
    q: string;
  };
}

export function parseClientListFilters(searchParams?: RawSearchParams) {
  const pagination = parsePaginationParams(searchParams, {
    defaultPageSize: 20,
    maxPageSize: 100,
    defaultSort: "name",
    defaultOrder: "asc",
    allowedSorts: ["name", "rif"],
  });

  const activeOnlyRaw =
    searchParams instanceof URLSearchParams
      ? searchParams.get("activeOnly")
      : Array.isArray(searchParams?.activeOnly)
        ? searchParams?.activeOnly[0]
        : searchParams?.activeOnly;
  const activeOnly = activeOnlyRaw === "true" || activeOnlyRaw === "1";

  const where: Prisma.ClientWhereInput = {};
  if (activeOnly) {
    where.isActive = true;
  }

  if (pagination.q) {
    const rifKey = normalizeRifSearchKey(pagination.q);
    const phoneDigits = pagination.q.replace(/\D/g, "");
    const orConditions: Prisma.ClientWhereInput[] = [
      { name: { contains: pagination.q, mode: "insensitive" } },
      { rif: { contains: pagination.q, mode: "insensitive" } },
    ];

    if (rifKey) {
      orConditions.push({
        normalizedRif: { contains: rifKey, mode: "insensitive" },
      });
    }

    if (phoneDigits) {
      const normalizedDigits = phoneDigits.startsWith("0")
        ? `58${phoneDigits.slice(1)}`
        : phoneDigits;
      orConditions.push({ phone: { contains: phoneDigits } });
      if (normalizedDigits !== phoneDigits) {
        orConditions.push({ phone: { contains: normalizedDigits } });
      }
    }

    where.OR = orConditions;
  }

  return {
    page: pagination.page,
    pageSize: pagination.pageSize,
    where,
    filters: {
      q: pagination.q,
    },
  };
}

// Consulta paginada real en servidor para directorio de clientes (4.2)
export async function listClientsPaginated(
  searchParams?: RawSearchParams
): Promise<ClientListResponse> {
  const { page, pageSize, where, filters } = parseClientListFilters(searchParams);
  const { skip, take } = getPrismaPagination({ page, pageSize });

  const [rows, total] = await Promise.all([
    prisma.client.findMany({
      where,
      skip,
      take,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: {
        id: true,
        name: true,
        rif: true,
        address: true,
        phone: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
    prisma.client.count({ where }),
  ]);

  const items: ClientListItem[] = rows.map((row) => ({
    id: row.id,
    name: row.name,
    rif: row.rif,
    address: row.address,
    phone: row.phone,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));

  return {
    ...buildPaginatedResult({ items, total, page, pageSize }),
    filters,
  };
}

// Consulta detalle de cliente para ficha individual (4.5)
export async function getClientById(id: string): Promise<ClientDetailItem | null> {
  const client = await prisma.client.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      rif: true,
      address: true,
      phone: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
      createdBy: {
        select: { name: true },
      },
    },
  });

  if (!client) return null;

  return {
    id: client.id,
    name: client.name,
    rif: client.rif,
    address: client.address,
    phone: client.phone,
    isActive: client.isActive,
    createdAt: client.createdAt.toISOString(),
    updatedAt: client.updatedAt.toISOString(),
    createdByName: client.createdBy?.name ?? null,
  };
}
