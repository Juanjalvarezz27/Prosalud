import type { Prisma, ProductPriceStatus } from "../../generated/prisma/client.ts";
import {
  getSearchParam,
  parsePaginationParams,
  type RawSearchParams,
} from "../pagination.ts";
import { cleanCatalogText } from "./normalize.ts";

const ALLOWED_PRICE_STATUSES = new Set<ProductPriceStatus>([
  "COMPLETO",
  "INCOMPLETO",
  "SIN_PRECIO",
]);

// Construye el filtro Prisma y los valores normalizados de búsqueda desde la URL
export function parseProductListFilters(searchParams?: RawSearchParams) {
  const { page, pageSize, q } = parsePaginationParams(searchParams, {
    defaultPageSize: 20,
  });

  const cleanQ = cleanCatalogText(q);
  const categoryId = getSearchParam(searchParams, "categoryId");
  const rawPriceStatus = getSearchParam(searchParams, "priceStatus").toUpperCase();
  const priceStatus = ALLOWED_PRICE_STATUSES.has(
    rawPriceStatus as ProductPriceStatus
  )
    ? (rawPriceStatus as ProductPriceStatus)
    : "";

  const rawStatus = getSearchParam(searchParams, "status").toLowerCase();
  const status =
    rawStatus === "inactive" || rawStatus === "all" ? rawStatus : "active";

  const where: Prisma.ProductWhereInput = {};

  if (cleanQ) {
    where.OR = [
      { description: { contains: cleanQ, mode: "insensitive" } },
      { category: { name: { contains: cleanQ, mode: "insensitive" } } },
    ];
  }

  if (categoryId) {
    where.categoryId = categoryId;
  }

  if (priceStatus) {
    where.priceStatus = priceStatus;
  }

  if (status === "active") {
    where.isActive = true;
  } else if (status === "inactive") {
    where.isActive = false;
  }

  return {
    page,
    pageSize,
    where,
    filters: {
      q: cleanQ,
      categoryId,
      priceStatus,
      status,
    },
  };
}
