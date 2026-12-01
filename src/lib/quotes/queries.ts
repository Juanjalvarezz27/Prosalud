import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../prisma.ts";
import {
  buildPaginatedResult,
  getPrismaPagination,
  parsePaginationParams,
  type PaginatedResult,
  type RawSearchParams,
} from "../pagination.ts";
import {
  getCaracasCalendarDate,
  getCaracasDayEndUtc,
  getCaracasDayStartUtc,
  addCaracasDays,
  parseIsoDateString,
  QUOTE_VALIDITY_DAYS,
} from "../dates.ts";
import { getQuoteValidityStatus, type QuoteValidityStatus } from "./validity.ts";

export interface QuoteListItem {
  id: string;
  quoteNumber: string;
  sequenceNumber: number;
  clientId: string | null;
  clientName: string;
  clientRif: string | null;
  subtotalRef: number;
  subtotalDivisas: number;
  discountTotalRef: number;
  totalRef: number;
  totalDivisas: number;
  totalBs: number;
  bcvRate: number;
  bcvRateDate: string;
  itemsCount: number;
  isConverted: boolean;
  convertedToDeliveryNoteId: string | null;
  convertedToNoteNumber: string | null;
  convertedAt: string | null;
  createdById: string | null;
  creatorName: string;
  createdAt: string;
  validity: QuoteValidityStatus;
}

export type QuoteStatusFilter = "all" | "active" | "converted";

export interface QuoteDetailItemLine {
  id: string;
  lineOrder: number;
  productId: string | null;
  description: string;
  quantity: number;
  priceDivisas: string;
  priceReferencial: string;
  discountType: "PERCENTAGE" | "FIXED_AMOUNT" | null;
  discountValue: string | null;
  discountLineRef: number;
  totalRef: number;
  totalDivisas: number;
}

export interface QuoteDetail extends QuoteListItem {
  clientAddress: string | null;
  clientPhone: string | null;
  discountType: "PERCENTAGE" | "FIXED_AMOUNT" | null;
  discountValue: string | null;
  items: QuoteDetailItemLine[];
}

export interface QuoteCreatorOption {
  id: string;
  name: string;
}

export interface QuoteListResponse extends PaginatedResult<QuoteListItem> {
  filters: {
    q: string;
    status: QuoteStatusFilter;
    clientId?: string;
    createdById?: string;
    date?: string;
  };
  creators: QuoteCreatorOption[];
}

// Limpieza perezosa D1 / R3 / S17: elimina cotizaciones no convertidas al vencer
export async function purgeExpiredQuotes(
  now: Date = new Date(),
  client: Pick<Prisma.TransactionClient, "quote"> = prisma
): Promise<number> {
  // La cotización vence al final del día 7; se elimina desde el día 8.
  const todayCal = getCaracasCalendarDate(now);
  const cutoffStartUtc = getCaracasDayStartUtc(
    addCaracasDays(todayCal, -QUOTE_VALIDITY_DAYS)
  );

  const deleted = await client.quote.deleteMany({
    where: {
      convertedAt: null,
      createdAt: {
        lt: cutoffStartUtc,
      },
    },
  });

  return deleted.count;
}

export function parseQuoteListFilters(searchParams?: RawSearchParams) {
  const pagination = parsePaginationParams(searchParams, {
    defaultPageSize: 20,
    maxPageSize: 100,
    defaultSort: "createdAt",
    defaultOrder: "desc",
    allowedSorts: ["createdAt", "quoteNumber", "totalRef", "clientNameSnapshot"],
  });

  const getParam = (k: string) => {
    if (!searchParams) return undefined;
    if (searchParams instanceof URLSearchParams) return searchParams.get(k) ?? undefined;
    const val = (searchParams as Record<string, string | string[] | undefined>)[k];
    return Array.isArray(val) ? val[0] : val;
  };

  const statusRaw = getParam("status");
  const status: QuoteStatusFilter =
    statusRaw === "active" || statusRaw === "converted" ? statusRaw : "all";

  const clientId = getParam("clientId")?.trim() || undefined;
  const createdById = getParam("createdById")?.trim() || undefined;
  const rawDate = getParam("date")?.trim() || undefined;
  let validDate: string | undefined;

  if (rawDate) {
    try {
      parseIsoDateString(rawDate);
      validDate = rawDate;
    } catch {
      validDate = undefined;
    }
  }

  const where: Prisma.QuoteWhereInput = {};

  if (status === "active") {
    where.convertedAt = null;
  } else if (status === "converted") {
    where.convertedAt = { not: null };
  }

  if (clientId) {
    where.clientId = clientId;
  }

  if (createdById) {
    where.createdById = createdById;
  }

  if (validDate) {
    where.createdAt = {
      gte: getCaracasDayStartUtc(validDate),
      lte: getCaracasDayEndUtc(validDate),
    };
  }

  if (pagination.q) {
    const q = pagination.q.trim();
    where.OR = [
      { quoteNumber: { contains: q, mode: "insensitive" } },
      { clientNameSnapshot: { contains: q, mode: "insensitive" } },
      { clientRifSnapshot: { contains: q, mode: "insensitive" } },
      { creatorNameSnapshot: { contains: q, mode: "insensitive" } },
      { convertedToNoteNumber: { contains: q, mode: "insensitive" } },
    ];
  }

  return {
    pagination,
    where,
    filters: {
      q: pagination.q,
      status,
      clientId,
      createdById,
      date: validDate,
    },
  };
}

export async function listQuotes(
  searchParams?: RawSearchParams,
  now: Date = new Date()
): Promise<QuoteListResponse> {
  // Ejecuta primero limpieza perezosa de cotizaciones vencidas no convertidas (D1 / S17)
  await purgeExpiredQuotes(now);

  const { pagination, where, filters } = parseQuoteListFilters(searchParams);
  const { skip, take } = getPrismaPagination(pagination);

  let orderBy: Prisma.QuoteOrderByWithRelationInput = { createdAt: "desc" };
  if (pagination.sort === "quoteNumber") {
    orderBy = { sequenceNumber: pagination.order };
  } else if (pagination.sort === "totalRef") {
    orderBy = { totalRef: pagination.order };
  } else if (pagination.sort === "clientNameSnapshot") {
    orderBy = { clientNameSnapshot: pagination.order };
  } else if (pagination.sort === "createdAt") {
    orderBy = { createdAt: pagination.order };
  }

  const [total, rows, creators] = await Promise.all([
    prisma.quote.count({ where }),
    prisma.quote.findMany({
      where,
      skip,
      take,
      orderBy,
      include: {
        _count: {
          select: { items: true },
        },
      },
    }),
    prisma.user.findMany({
      where: { isActive: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const items: QuoteListItem[] = rows.map((row) => ({
    id: row.id,
    quoteNumber: row.quoteNumber,
    sequenceNumber: row.sequenceNumber,
    clientId: row.clientId,
    clientName: row.clientNameSnapshot,
    clientRif: row.clientRifSnapshot,
    subtotalRef: Number(row.subtotalRef),
    subtotalDivisas: Number(row.subtotalDivisas),
    discountTotalRef: Number(row.discountTotalRef),
    totalRef: Number(row.totalRef),
    totalDivisas: Number(row.totalDivisas),
    totalBs: Number(row.totalBs),
    bcvRate: Number(row.bcvRateSnapshot),
    bcvRateDate: row.bcvRateDateSnapshot,
    itemsCount: row._count.items,
    isConverted: Boolean(row.convertedAt),
    convertedToDeliveryNoteId: row.convertedToDeliveryNoteId,
    convertedToNoteNumber: row.convertedToNoteNumber,
    convertedAt: row.convertedAt ? row.convertedAt.toISOString() : null,
    createdById: row.createdById,
    creatorName: row.creatorNameSnapshot,
    createdAt: row.createdAt.toISOString(),
    validity: getQuoteValidityStatus(row.createdAt, row.convertedAt, now),
  }));

  return {
    ...buildPaginatedResult({
      items,
      total,
      page: pagination.page,
      pageSize: pagination.pageSize,
    }),
    filters,
    creators,
  };
}

// Consulta de detalle completo de una cotización (5.7 / R3)
export async function getQuoteDetail(
  id: string,
  now: Date = new Date()
): Promise<QuoteDetail | null> {
  await purgeExpiredQuotes(now);

  const row = await prisma.quote.findUnique({
    where: { id },
    include: {
      items: {
        orderBy: { lineOrder: "asc" },
      },
    },
  });

  if (!row) return null;

  return {
    id: row.id,
    quoteNumber: row.quoteNumber,
    sequenceNumber: row.sequenceNumber,
    clientId: row.clientId,
    clientName: row.clientNameSnapshot,
    clientRif: row.clientRifSnapshot,
    clientAddress: row.clientAddressSnapshot,
    clientPhone: row.clientPhoneSnapshot,
    subtotalRef: Number(row.subtotalRef),
    subtotalDivisas: Number(row.subtotalDivisas),
    discountType: row.discountType,
    discountValue: row.discountValue ? row.discountValue.toString() : null,
    discountTotalRef: Number(row.discountTotalRef),
    totalRef: Number(row.totalRef),
    totalDivisas: Number(row.totalDivisas),
    totalBs: Number(row.totalBs),
    bcvRate: Number(row.bcvRateSnapshot),
    bcvRateDate: row.bcvRateDateSnapshot,
    itemsCount: row.items.length,
    isConverted: Boolean(row.convertedAt),
    convertedToDeliveryNoteId: row.convertedToDeliveryNoteId,
    convertedToNoteNumber: row.convertedToNoteNumber,
    convertedAt: row.convertedAt ? row.convertedAt.toISOString() : null,
    createdById: row.createdById,
    creatorName: row.creatorNameSnapshot,
    createdAt: row.createdAt.toISOString(),
    validity: getQuoteValidityStatus(row.createdAt, row.convertedAt, now),
    items: row.items.map((item) => ({
      id: item.id,
      lineOrder: item.lineOrder,
      productId: item.productId,
      description: item.descriptionSnapshot,
      quantity: item.quantity,
      priceDivisas: Number(item.priceDivisasSnapshot).toFixed(2),
      priceReferencial: Number(item.priceRefSnapshot).toFixed(2),
      discountType: item.discountType,
      discountValue: item.discountValue ? item.discountValue.toString() : null,
      discountLineRef: Number(item.discountLineRef),
      totalRef: Number(item.totalRef),
      totalDivisas: Number(item.totalDivisas),
    })),
  };
}
