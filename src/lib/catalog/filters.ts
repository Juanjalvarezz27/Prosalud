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

export type ProductPriceFilterValue =
  | ""
  | ProductPriceStatus
  | "CON_FORANEO"
  | "SIN_FORANEO";

// Construye el filtro Prisma y los valores normalizados de búsqueda desde la URL
export function parseProductListFilters(searchParams?: RawSearchParams) {
  const { page, pageSize, q } = parsePaginationParams(searchParams, {
    defaultPageSize: 20,
  });

  const cleanQ = cleanCatalogText(q);
  const categoryId = getSearchParam(searchParams, "categoryId");
  const rawPriceStatus = getSearchParam(searchParams, "priceStatus").toUpperCase();
  const priceStatus: ProductPriceFilterValue =
    rawPriceStatus === "CON_FORANEO" || rawPriceStatus === "SIN_FORANEO"
      ? rawPriceStatus
      : ALLOWED_PRICE_STATUSES.has(rawPriceStatus as ProductPriceStatus)
        ? (rawPriceStatus as ProductPriceStatus)
        : "";

  const rawStatus = getSearchParam(searchParams, "status").toLowerCase();
  const status =
    rawStatus === "inactive" || rawStatus === "all" ? rawStatus : "active";

  const where: Prisma.ProductWhereInput = {};

  if (cleanQ) {
    const tokens = cleanQ.split(/\s+/).filter(Boolean).slice(0, 10);
    if (tokens.length === 1) {
      where.OR = [
        { description: { contains: tokens[0], mode: "insensitive" } },
        { category: { name: { contains: tokens[0], mode: "insensitive" } } },
      ];
    } else if (tokens.length > 1) {
      where.AND = tokens.map((token) => ({
        OR: [
          { description: { contains: token, mode: "insensitive" } },
          { category: { name: { contains: token, mode: "insensitive" } } },
        ],
      }));
    }
  }

  if (categoryId) {
    where.categoryId = categoryId;
  }

  if (priceStatus === "CON_FORANEO") {
    where.priceReferencialForaneo = { not: null };
  } else if (priceStatus === "SIN_FORANEO") {
    where.priceReferencialForaneo = null;
  } else if (priceStatus) {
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
