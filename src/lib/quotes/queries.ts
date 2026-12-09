import type { Prisma } from "../../generated/prisma/client.js";
import { getActiveBcvRate, type ActiveBcvRateResult } from "../bcv/service.ts";
import {
  centsToDecimalString,
  convertRefCentsToBsCents,
  parseCents,
  parseRate,
} from "../money.ts";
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
import { trySignPublicDocPath } from "../whatsapp/public-doc-token.ts";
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
  publicSharePath?: string;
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

// Fecha de corte UTC para cotizaciones no convertidas vencidas (R3: 7 días calendario Caracas)
export function getExpiredQuotesCutoffUtc(now: Date = new Date()): Date {
  const todayCal = getCaracasCalendarDate(now);
  return getCaracasDayStartUtc(addCaracasDays(todayCal, -QUOTE_VALIDITY_DAYS));
}

// Limpieza explícita D1 / R3 / S17: elimina cotizaciones no convertidas al vencer (invocable en cron o mantenimiento)
export async function purgeExpiredQuotes(
  now: Date = new Date(),
  client: Pick<Prisma.TransactionClient, "quote"> = prisma
): Promise<number> {
  const cutoffStartUtc = getExpiredQuotesCutoffUtc(now);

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
    statusRaw === "all" || statusRaw === "converted" ? statusRaw : "active";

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

// Las cotizaciones vigentes recalculan Bs. según la tasa BCV del día; las convertidas mantienen su tasa congelada
function resolveQuoteBcvMetrics(
  row: {
    convertedAt: Date | null;
    totalRef: { toString(): string };
    totalBs: { toString(): string };
    bcvRateSnapshot: { toString(): string };
    bcvRateDateSnapshot: string;
  },
  activeRate: ActiveBcvRateResult | null
): { totalBs: number; bcvRate: number; bcvRateDate: string } {
  if (!row.convertedAt && activeRate) {
    const totalRefCents = parseCents(row.totalRef.toString());
    const rateScaled = parseRate(activeRate.rate.value);
    const totalBsCents =
      totalRefCents > 0n ? convertRefCentsToBsCents(totalRefCents, rateScaled) : 0n;

    return {
      totalBs: Number(centsToDecimalString(totalBsCents)),
      bcvRate: Number(activeRate.rate.value),
      bcvRateDate: activeRate.rate.effectiveDate,
    };
  }

  return {
    totalBs: Number(row.totalBs),
    bcvRate: Number(row.bcvRateSnapshot),
    bcvRateDate: row.bcvRateDateSnapshot,
  };
}

export async function listQuotes(
  searchParams?: RawSearchParams,
  now: Date = new Date()
): Promise<QuoteListResponse> {
  const { pagination, where: baseWhere, filters } = parseQuoteListFilters(searchParams);
  const { skip, take } = getPrismaPagination(pagination);
  const cutoffStartUtc = getExpiredQuotesCutoffUtc(now);

  // Filtra cotizaciones vencidas no convertidas en lectura sin disparar DELETE en GET
  const where: Prisma.QuoteWhereInput = {
    AND: [
      baseWhere,
      {
        OR: [{ convertedAt: { not: null } }, { createdAt: { gte: cutoffStartUtc } }],
      },
    ],
  };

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

  const [total, rows, activeRate] = await Promise.all([
    prisma.quote.count({ where }),
    prisma.quote.findMany({
      where,
      skip,
      take,
      orderBy,
      select: {
        id: true,
        quoteNumber: true,
        sequenceNumber: true,
        clientId: true,
        clientNameSnapshot: true,
        clientRifSnapshot: true,
        subtotalRef: true,
        subtotalDivisas: true,
        discountTotalRef: true,
        totalRef: true,
        totalDivisas: true,
        totalBs: true,
        bcvRateSnapshot: true,
        bcvRateDateSnapshot: true,
        convertedAt: true,
        convertedToDeliveryNoteId: true,
        convertedToNoteNumber: true,
        createdById: true,
        creatorNameSnapshot: true,
        createdAt: true,
        _count: {
          select: { items: true },
        },
      },
    }),
    getActiveBcvRate(now),
  ]);
  const creators: QuoteCreatorOption[] = [];

  const items: QuoteListItem[] = rows.map((row) => {
    const bcvMetrics = resolveQuoteBcvMetrics(row, activeRate);
    return {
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
      totalBs: bcvMetrics.totalBs,
      bcvRate: bcvMetrics.bcvRate,
      bcvRateDate: bcvMetrics.bcvRateDate,
      itemsCount: row._count.items,
      isConverted: Boolean(row.convertedAt),
      convertedToDeliveryNoteId: row.convertedToDeliveryNoteId,
      convertedToNoteNumber: row.convertedToNoteNumber,
      convertedAt: row.convertedAt ? row.convertedAt.toISOString() : null,
      createdById: row.createdById,
      creatorName: row.creatorNameSnapshot,
      createdAt: row.createdAt.toISOString(),
      validity: getQuoteValidityStatus(row.createdAt, row.convertedAt, now),
    };
  });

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

// Consulta de detalle completo de una cotización en 1 sola query (5.7 / R3)
async function getQuoteDetailByWhere(
  where: Prisma.QuoteWhereUniqueInput,
  now: Date = new Date()
): Promise<QuoteDetail | null> {
  const cutoffStartUtc = getExpiredQuotesCutoffUtc(now);

  const [row, activeRate] = await Promise.all([
    prisma.quote.findUnique({
      where,
      include: {
        items: {
          orderBy: { lineOrder: "asc" },
        },
      },
    }),
    getActiveBcvRate(now),
  ]);

  if (!row || (!row.convertedAt && row.createdAt < cutoffStartUtc)) return null;

  const bcvMetrics = resolveQuoteBcvMetrics(row, activeRate);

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
    totalBs: bcvMetrics.totalBs,
    bcvRate: bcvMetrics.bcvRate,
    bcvRateDate: bcvMetrics.bcvRateDate,
    itemsCount: row.items.length,
    isConverted: Boolean(row.convertedAt),
    convertedToDeliveryNoteId: row.convertedToDeliveryNoteId,
    convertedToNoteNumber: row.convertedToNoteNumber,
    convertedAt: row.convertedAt ? row.convertedAt.toISOString() : null,
    createdById: row.createdById,
    creatorName: row.creatorNameSnapshot,
    createdAt: row.createdAt.toISOString(),
    validity: getQuoteValidityStatus(row.createdAt, row.convertedAt, now),
    publicSharePath: trySignPublicDocPath("quote", row.quoteNumber),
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

export async function getQuoteDetail(
  id: string,
  now: Date = new Date()
): Promise<QuoteDetail | null> {
  return getQuoteDetailByWhere({ id }, now);
}

export async function getQuoteDetailByNumber(
  quoteNumber: string,
  now: Date = new Date()
): Promise<QuoteDetail | null> {
  return getQuoteDetailByWhere({ quoteNumber }, now);
}
