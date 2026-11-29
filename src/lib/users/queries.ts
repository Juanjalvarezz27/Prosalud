import { prisma } from "@/src/lib/prisma";
import type { Prisma, UserRole } from "@/src/generated/prisma/client";
import {
  buildPaginatedResult,
  getPrismaPagination,
  getSearchParam,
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

  const roleParam = getSearchParam(searchParams, "role").toUpperCase();
  const statusParam = getSearchParam(searchParams, "status").toLowerCase();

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

  const [rows, total] = await Promise.all([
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
