import { prisma } from "@/src/lib/prisma";
import type { ProductPriceStatus } from "@/src/generated/prisma/client";
import {
  buildPaginatedResult,
  getPrismaPagination,
  type PaginatedResult,
  type RawSearchParams,
} from "@/src/lib/pagination";
import { hasProductDocuments } from "./deletion";
import { parseProductListFilters } from "./filters";

export { parseProductListFilters };

export interface ProductListItem {
  id: string;
  description: string;
  categoryId: string;
  categoryName: string;
  priceDivisas: string | null;
  priceReferencial: string | null;
  priceReferencialForaneo: string | null;
  costUsd?: string | null;
  marginDivisasPct?: string | null;
  refGapPct?: string | null;
  foraneoGapPct?: string | null;
  priceStatus: ProductPriceStatus;
  isActive: boolean;
  updatedAt: string;
}

export interface CategoryOption {
  id: string;
  name: string;
  isActive: boolean;
}

export interface ProductCategoryGroup extends CategoryOption {
  productCount: number;
}

export interface ProductCategoryGroupsResponse {
  filters: ProductListResponse["filters"];
  categories: CategoryOption[];
  groups: ProductCategoryGroup[];
  total: number;
}

export interface CategoryManageItem extends CategoryOption {
  productCount: number;
  createdAt: string;
  updatedAt: string;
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

export interface ProductDetailItem extends ProductListItem {
  categoryIsActive: boolean;
  createdAt: string;
  canDelete: boolean;
}

// Consulta paginada real en servidor para el catálogo de productos (3.2)
export async function listProductsPaginated(
  searchParams?: RawSearchParams,
  options?: { includeCosts?: boolean }
): Promise<ProductListResponse> {
  const includeCosts = options?.includeCosts === true;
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
        priceReferencialForaneo: true,
        costUsd: includeCosts,
        marginDivisasPct: includeCosts,
        refGapPct: includeCosts,
        foraneoGapPct: includeCosts,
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
    priceReferencialForaneo: row.priceReferencialForaneo
      ? row.priceReferencialForaneo.toFixed(2)
      : null,
    ...(includeCosts
      ? {
          costUsd: row.costUsd ? row.costUsd.toFixed(2) : null,
          marginDivisasPct: row.marginDivisasPct
            ? row.marginDivisasPct.toFixed(2)
            : null,
          refGapPct: row.refGapPct ? row.refGapPct.toFixed(2) : null,
          foraneoGapPct: row.foraneoGapPct
            ? row.foraneoGapPct.toFixed(2)
            : null,
        }
      : {}),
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

export async function listProductCategoryGroups(
  searchParams?: RawSearchParams
): Promise<ProductCategoryGroupsResponse> {
  const { where, filters } = parseProductListFilters(searchParams);
  const [counts, categories] = await Promise.all([
    prisma.product.groupBy({
      by: ["categoryId"],
      where,
      _count: { _all: true },
    }),
    prisma.category.findMany({
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        isActive: true,
      },
    }),
  ]);

  const productCounts = new Map(
    counts.map((item) => [item.categoryId, item._count._all])
  );
  const groups = categories
    .map((category) => ({
      ...category,
      productCount: productCounts.get(category.id) ?? 0,
    }))
    .filter((category) => category.productCount > 0)
    .sort((left, right) => left.name.localeCompare(right.name));

  return {
    groups,
    categories,
    filters,
    total: groups.reduce((count, category) => count + category.productCount, 0),
  };
}

// Consulta de detalle de un producto por ID para vista y API (3.3)
export async function getProductDetailById(
  id: string,
  options?: { includeCosts?: boolean }
): Promise<ProductDetailItem | null> {
  const includeCosts = options?.includeCosts === true;
  const row = await prisma.product.findUnique({
    where: { id },
    select: {
      id: true,
      description: true,
      categoryId: true,
      category: {
        select: {
          name: true,
          isActive: true,
        },
      },
      priceDivisas: true,
      priceReferencial: true,
      priceReferencialForaneo: true,
      costUsd: includeCosts,
      marginDivisasPct: includeCosts,
      refGapPct: includeCosts,
      foraneoGapPct: includeCosts,
      priceStatus: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
      _count: {
        select: {
          quoteItems: true,
          deliveryNoteItems: true,
        },
      },
    },
  });

  if (!row) return null;

  return {
    id: row.id,
    description: row.description,
    categoryId: row.categoryId,
    categoryName: row.category.name,
    categoryIsActive: row.category.isActive,
    priceDivisas: row.priceDivisas ? row.priceDivisas.toFixed(2) : null,
    priceReferencial: row.priceReferencial
      ? row.priceReferencial.toFixed(2)
      : null,
    priceReferencialForaneo: row.priceReferencialForaneo
      ? row.priceReferencialForaneo.toFixed(2)
      : null,
    ...(includeCosts
      ? {
          costUsd: row.costUsd ? row.costUsd.toFixed(2) : null,
          marginDivisasPct: row.marginDivisasPct
            ? row.marginDivisasPct.toFixed(2)
            : null,
          refGapPct: row.refGapPct ? row.refGapPct.toFixed(2) : null,
          foraneoGapPct: row.foraneoGapPct
            ? row.foraneoGapPct.toFixed(2)
            : null,
        }
      : {}),
    priceStatus: row.priceStatus,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    canDelete: !hasProductDocuments(row._count),
  };
}

// Lista todas las categorías con su conteo de productos para gestión admin (3.4)
export async function listCategoriesWithCounts(): Promise<CategoryManageItem[]> {
  const rows = await prisma.category.findMany({
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
      _count: {
        select: { products: true },
      },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    isActive: row.isActive,
    productCount: row._count.products,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}
