import { prisma } from "@/src/lib/prisma";
import type { ProductPriceStatus } from "@/src/generated/prisma/client";
import {
  buildPaginatedResult,
  getPrismaPagination,
  type PaginatedResult,
  type RawSearchParams,
} from "@/src/lib/pagination";
import { parseProductListFilters } from "./filters";

export { parseProductListFilters };

export interface ProductListItem {
  id: string;
  description: string;
  categoryId: string;
  categoryName: string;
  priceDivisas: string | null;
  priceReferencial: string | null;
  priceStatus: ProductPriceStatus;
  isActive: boolean;
  updatedAt: string;
}

export interface CategoryOption {
  id: string;
  name: string;
  isActive: boolean;
}

export interface ProductListResponse extends PaginatedResult<ProductListItem> {
  filters: {
    q: string;
    categoryId: string;
    priceStatus: string;
    status: string;
  };
  categories: CategoryOption[];
}

// Consulta paginada real en servidor para el catálogo de productos (3.2)
export async function listProductsPaginated(
  searchParams?: RawSearchParams
): Promise<ProductListResponse> {
  const { page, pageSize, where, filters } = parseProductListFilters(searchParams);
  const { skip, take } = getPrismaPagination({ page, pageSize });

  const [rows, total, categories] = await Promise.all([
    prisma.product.findMany({
      where,
      skip,
      take,
      orderBy: [{ category: { name: "asc" } }, { description: "asc" }, { id: "asc" }],
      select: {
        id: true,
        description: true,
        categoryId: true,
        category: {
          select: { name: true },
        },
        priceDivisas: true,
        priceReferencial: true,
        priceStatus: true,
        isActive: true,
        updatedAt: true,
      },
    }),
    prisma.product.count({ where }),
    prisma.category.findMany({
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        isActive: true,
      },
    }),
  ]);

  const items: ProductListItem[] = rows.map((row) => ({
    id: row.id,
    description: row.description,
    categoryId: row.categoryId,
    categoryName: row.category.name,
    priceDivisas: row.priceDivisas ? row.priceDivisas.toFixed(2) : null,
    priceReferencial: row.priceReferencial
      ? row.priceReferencial.toFixed(2)
      : null,
    priceStatus: row.priceStatus,
    isActive: row.isActive,
    updatedAt: row.updatedAt.toISOString(),
  }));

  const paginated = buildPaginatedResult({
    items,
    total,
    page,
    pageSize,
  });

  return {
    ...paginated,
    filters,
    categories,
  };
}
