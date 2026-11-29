import { prisma } from "@/src/lib/prisma";
import type { Prisma, UserRole } from "@/src/generated/prisma/client";
import {
  buildPaginatedResult,
  getPrismaPagination,
  parsePaginationParams,
  type PaginatedResult,
  type RawSearchParams,
} from "@/src/lib/pagination";

export interface UserListItem {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
}

export interface UsersListResponse extends PaginatedResult<UserListItem> {
  filters: {
    q: string;
    role: string;
    status: string;
  };
}

function getStringParam(
  params: RawSearchParams | undefined,
  key: string
): string {
  if (!params) return "";
  if (params instanceof URLSearchParams) {
    return (params.get(key) ?? "").trim();
  }
  const value = params[key];
  return (Array.isArray(value) ? value[0] : value ?? "").trim();
}

// Consulta paginada en servidor con filtros y orden estable (nunca expone passwordHash)
export async function listUsersPaginated(
  searchParams?: RawSearchParams
): Promise<UsersListResponse> {
  const { page, pageSize, q, sort, order } = parsePaginationParams(
    searchParams,
    {
      defaultPageSize: 15,
      defaultSort: "createdAt",
      defaultOrder: "desc",
      allowedSorts: ["name", "email", "role", "createdAt"],
    }
  );

  const roleParam = getStringParam(searchParams, "role").toUpperCase();
  const statusParam = getStringParam(searchParams, "status").toLowerCase();

  const where: Prisma.UserWhereInput = {};

  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
    ];
  }

  if (roleParam === "ADMIN" || roleParam === "TRABAJADOR") {
    where.role = roleParam;
  }

  if (statusParam === "active") {
    where.isActive = true;
  } else if (statusParam === "inactive") {
    where.isActive = false;
  }

  const primaryOrder: Prisma.UserOrderByWithRelationInput =
    sort === "name"
      ? { name: order }
      : sort === "email"
        ? { email: order }
        : sort === "role"
          ? { role: order }
          : { createdAt: order };

  const { skip, take } = getPrismaPagination({ page, pageSize });

  const [rows, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      skip,
      take,
      orderBy: [primaryOrder, { id: "asc" }],
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    }),
    prisma.user.count({ where }),
  ]);

  const paginated = buildPaginatedResult({
    items: rows.map((u) => ({
      ...u,
      createdAt: u.createdAt.toISOString(),
    })),
    total,
    page,
    pageSize,
  });

  return {
    ...paginated,
    filters: {
      q,
      role: roleParam === "ADMIN" || roleParam === "TRABAJADOR" ? roleParam : "",
      status:
        statusParam === "active" || statusParam === "inactive" ? statusParam : "",
    },
  };
}
