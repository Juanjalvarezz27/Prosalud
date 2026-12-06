import type { DeliveryNoteStatus, Prisma } from "../../generated/prisma/client.js";
import type { PaymentHistoryItem } from "../payments/service.ts";
import { prisma } from "../prisma.ts";
import { sumPendingDivisasNumber } from "./balances.ts";
import {
  buildPaginatedResult,
  getPrismaPagination,
  parsePaginationParams,
  type PaginatedResult,
  type RawSearchParams,
} from "../pagination.ts";
import {
  formatCaracasIsoDate,
  getCaracasDayEndUtc,
  getCaracasDayStartUtc,
  isCreditOverdue,
  parseIsoDateString,
} from "../dates.ts";

export type DeliveryNoteEffectiveStatus = DeliveryNoteStatus;
export type DeliveryNotePaymentTerm = "CONTADO" | "CREDITO";
export type DeliveryNoteStatusFilter =
  | "all"
  | "pending"
  | "paid"
  | "overdue"
  | "voided";

export interface DeliveryNoteListItem {
  id: string;
  noteNumber: string;
  sequenceNumber: number;
  quoteId: string | null;
  quoteNumber: string | null;
  clientId: string | null;
  clientName: string;
  clientRif: string | null;
  totalRef: number;
  totalDivisas: number;
  totalBs: number;
  pendingRefBalance: number;
  pendingDivisas: number;
  paymentTerm: DeliveryNotePaymentTerm;
  bcvRate: number;
  bcvRateDate: string;
  itemsCount: number;
  status: DeliveryNoteEffectiveStatus;
  dueDate: string;
  issuedAt: string;
  createdById: string | null;
  creatorName: string;
  voidedAt: string | null;
  voidReason: string | null;
  voidedByName: string | null;
}

export interface DeliveryNoteDetailItemLine {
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
  pendingRefBalance: number;
}

export interface DeliveryNoteDetail extends DeliveryNoteListItem {
  clientAddress: string | null;
  clientPhone: string | null;
  subtotalRef: number;
  subtotalDivisas: number;
  discountType: "PERCENTAGE" | "FIXED_AMOUNT" | null;
  discountValue: string | null;
  discountTotalRef: number;
  notes: string | null;
  items: DeliveryNoteDetailItemLine[];
  payments: PaymentHistoryItem[];
}

export interface DeliveryNoteListResponse
  extends PaginatedResult<DeliveryNoteListItem> {
  filters: {
    q: string;
    status: DeliveryNoteStatusFilter;
    clientId?: string;
    createdById?: string;
    date?: string;
  };
}

// Deriva el estado real de la nota según anulación, saldo y vencimiento (6.5 / R8 / R11)
export function deriveDeliveryNoteStatus(
  rawStatus: DeliveryNoteStatus,
  pendingRefBalance: number,
  issuedAt: Date | string,
  now: Date = new Date()
): DeliveryNoteEffectiveStatus {
  if (rawStatus === "VOIDED") return "VOIDED";
  if (pendingRefBalance <= 0) return "PAID";
  if (isCreditOverdue(issuedAt, now)) return "OVERDUE";
  return "PENDING";
}

// Determina si fue emitida de contado (saldada completa al emitir) o a crédito (7.6 / S4)
export function deriveDeliveryNotePaymentTerm(params: {
  totalRef: number;
  issuedAt: Date;
  payments: Array<{ paidAt: Date; totalRefCanceled: { toString(): string } | number }>;
}): DeliveryNotePaymentTerm {
  const issuedMs = params.issuedAt.getTime();
  const paidAtEmission = params.payments.reduce((acc, p) => {
    if (Math.abs(p.paidAt.getTime() - issuedMs) <= 10_000) {
      return acc + Number(p.totalRefCanceled);
    }
    return acc;
  }, 0);
  return paidAtEmission + 0.001 >= params.totalRef && params.totalRef > 0
    ? "CONTADO"
    : "CREDITO";
}

export function parseDeliveryNoteListFilters(
  searchParams?: RawSearchParams,
  now: Date = new Date()
) {
  const pagination = parsePaginationParams(searchParams, {
    defaultPageSize: 20,
    maxPageSize: 100,
    defaultSort: "issuedAt",
    defaultOrder: "desc",
    allowedSorts: ["issuedAt", "sequenceNumber", "totalRef", "clientNameSnapshot"],
  });

  const getParam = (k: string) => {
    if (!searchParams) return undefined;
    if (searchParams instanceof URLSearchParams) return searchParams.get(k) ?? undefined;
    const val = (searchParams as Record<string, string | string[] | undefined>)[k];
    return Array.isArray(val) ? val[0] : val;
  };

  const statusRaw = getParam("status");
  const status: DeliveryNoteStatusFilter =
    statusRaw === "pending" ||
    statusRaw === "paid" ||
    statusRaw === "overdue" ||
    statusRaw === "voided"
      ? statusRaw
      : "all";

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

  const todayIso = formatCaracasIsoDate(now);
  const where: Prisma.DeliveryNoteWhereInput = {};

  if (status === "voided") {
    where.status = "VOIDED";
  } else if (status === "paid") {
    where.status = { not: "VOIDED" };
    where.pendingRefBalance = { lte: 0 };
  } else if (status === "overdue") {
    where.status = { not: "VOIDED" };
    where.pendingRefBalance = { gt: 0 };
    where.dueDate = { lt: todayIso };
  } else if (status === "pending") {
    where.status = { not: "VOIDED" };
    where.pendingRefBalance = { gt: 0 };
    where.dueDate = { gte: todayIso };
  }

  if (clientId) where.clientId = clientId;
  if (createdById) where.createdById = createdById;
  if (validDate) {
    where.issuedAt = {
      gte: getCaracasDayStartUtc(validDate),
      lte: getCaracasDayEndUtc(validDate),
    };
  }

  if (pagination.q) {
    const q = pagination.q.trim();
    where.OR = [
      { noteNumber: { contains: q, mode: "insensitive" } },
      { quoteNumberSnapshot: { contains: q, mode: "insensitive" } },
      { clientNameSnapshot: { contains: q, mode: "insensitive" } },
      { clientRifSnapshot: { contains: q, mode: "insensitive" } },
      { creatorNameSnapshot: { contains: q, mode: "insensitive" } },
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

// Listado paginado en servidor de notas de entrega (6.5 / R12)
export async function listDeliveryNotes(
  searchParams?: RawSearchParams,
  now: Date = new Date()
): Promise<DeliveryNoteListResponse> {
  const { pagination, where, filters } = parseDeliveryNoteListFilters(
    searchParams,
    now
  );
  const { skip, take } = getPrismaPagination(pagination);

  let orderBy: Prisma.DeliveryNoteOrderByWithRelationInput = { issuedAt: "desc" };
  if (pagination.sort === "sequenceNumber") {
    orderBy = { sequenceNumber: pagination.order };
  } else if (pagination.sort === "totalRef") {
    orderBy = { totalRef: pagination.order };
  } else if (pagination.sort === "clientNameSnapshot") {
    orderBy = { clientNameSnapshot: pagination.order };
  }

  const [total, rows] = await Promise.all([
    prisma.deliveryNote.count({ where }),
    prisma.deliveryNote.findMany({
      where,
      skip,
      take,
      orderBy,
      include: {
        _count: { select: { items: true } },
        items: {
          where: { pendingRefBalance: { gt: 0 } },
          select: {
            totalRef: true,
            totalDivisas: true,
            pendingRefBalance: true,
          },
        },
        payments: {
          select: {
            paidAt: true,
            totalRefCanceled: true,
          },
        },
      },
    }),
  ]);

  const items: DeliveryNoteListItem[] = rows.map((row) => {
    const pendingRef = Number(row.pendingRefBalance);
    const totalRef = Number(row.totalRef);
    const pendingDivisas =
      row.status === "VOIDED" || pendingRef <= 0
        ? 0
        : sumPendingDivisasNumber(row.items);
    return {
      id: row.id,
      noteNumber: row.noteNumber,
      sequenceNumber: row.sequenceNumber,
      quoteId: row.quoteId,
      quoteNumber: row.quoteNumberSnapshot,
      clientId: row.clientId,
      clientName: row.clientNameSnapshot,
      clientRif: row.clientRifSnapshot,
      totalRef,
      totalDivisas: Number(row.totalDivisas),
      totalBs: Number(row.totalBs),
      pendingRefBalance: pendingRef,
      pendingDivisas,
      paymentTerm: deriveDeliveryNotePaymentTerm({
        totalRef,
        issuedAt: row.issuedAt,
        payments: row.payments,
      }),
      bcvRate: Number(row.bcvRateSnapshot),
      bcvRateDate: row.bcvRateDateSnapshot,
      itemsCount: row._count.items,
      status: deriveDeliveryNoteStatus(row.status, pendingRef, row.issuedAt, now),
      dueDate: row.dueDate,
      issuedAt: row.issuedAt.toISOString(),
      createdById: row.createdById,
      creatorName: row.creatorNameSnapshot,
      voidedAt: row.voidedAt ? row.voidedAt.toISOString() : null,
      voidReason: row.voidReason,
      voidedByName: row.voidedByNameSnapshot,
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
  };
}

// Consulta de detalle completo de nota de entrega (6.5)
export async function getDeliveryNoteDetail(
  id: string,
  now: Date = new Date()
): Promise<DeliveryNoteDetail | null> {
  const row = await prisma.deliveryNote.findUnique({
    where: { id },
    include: {
      items: { orderBy: { lineOrder: "asc" } },
      payments: {
        orderBy: { paidAt: "desc" },
        include: { methods: true },
      },
    },
  });

  if (!row) return null;

  const pendingRef = Number(row.pendingRefBalance);
  const totalRef = Number(row.totalRef);
  const pendingDivisas =
    row.status === "VOIDED" || pendingRef <= 0
      ? 0
      : sumPendingDivisasNumber(row.items);

  return {
    id: row.id,
    noteNumber: row.noteNumber,
    sequenceNumber: row.sequenceNumber,
    quoteId: row.quoteId,
    quoteNumber: row.quoteNumberSnapshot,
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
    totalRef,
    totalDivisas: Number(row.totalDivisas),
    totalBs: Number(row.totalBs),
    pendingRefBalance: pendingRef,
    pendingDivisas,
    paymentTerm: deriveDeliveryNotePaymentTerm({
      totalRef,
      issuedAt: row.issuedAt,
      payments: row.payments,
    }),
    bcvRate: Number(row.bcvRateSnapshot),
    bcvRateDate: row.bcvRateDateSnapshot,
    itemsCount: row.items.length,
    status: deriveDeliveryNoteStatus(row.status, pendingRef, row.issuedAt, now),
    dueDate: row.dueDate,
    notes: row.notes ?? null,
    issuedAt: row.issuedAt.toISOString(),
    createdById: row.createdById,
    creatorName: row.creatorNameSnapshot,
    voidedAt: row.voidedAt ? row.voidedAt.toISOString() : null,
    voidReason: row.voidReason,
    voidedByName: row.voidedByNameSnapshot,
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
      pendingRefBalance: Number(item.pendingRefBalance),
    })),
    payments: row.payments.map((p) => ({
      id: p.id,
      mode: p.mode,
      bcvRate: Number(p.bcvRateSnapshot),
      bcvRateDate: p.bcvRateDateSnapshot,
      totalCashUsd: Number(p.totalCashUsd),
      totalBs: Number(p.totalBs),
      totalRefCanceled: Number(p.totalRefCanceled),
      paidAt: p.paidAt.toISOString(),
      creatorName: p.creatorNameSnapshot,
      methods: p.methods.map((m) => ({
        id: m.id,
        method: m.method,
        amount: Number(m.amount),
        reference: m.reference,
      })),
    })),
  };
}
