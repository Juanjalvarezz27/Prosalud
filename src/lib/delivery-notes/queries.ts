import type { DeliveryNoteStatus, Prisma } from "../../generated/prisma/client.js";
import { getActiveBcvRate, type ActiveBcvRateResult } from "../bcv/service.ts";
import {
  centsToDecimalString,
  convertRefCentsToBsCents,
  parseCents,
  parseRate,
} from "../money.ts";
import type { PaymentHistoryItem } from "../payments/service.ts";
import { prisma } from "../prisma.ts";
import { trySignPublicDocPath } from "../whatsapp/public-doc-token.ts";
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
export type PaidBreakdownMode = "CASH_USD" | "BS" | "MIXED";

export interface PaidBreakdown {
  mode: PaidBreakdownMode;
  totalCashUsd: number;
  totalBs: number;
  usedForaneo?: boolean;
}

export type ItemPaymentMode = "CASH_USD" | "BS_REF" | "BS_FORANEO" | "MIXED";

export interface DeliveryNoteItemPaymentSummary {
  mode: ItemPaymentMode;
  cashUsdPaid: number;
  bsPaid: number;
  usedForaneo: boolean;
}

export function summarizePaidBreakdown(
  payments: Array<{
    totalCashUsd: { toString(): string } | number;
    totalBs: { toString(): string } | number;
    allocations?: Array<{ usedForaneo: boolean }>;
  }>
): PaidBreakdown | null {
  if (payments.length === 0) return null;
  let cashCents = 0n;
  let bsCents = 0n;
  let usedForaneo = false;
  for (const payment of payments) {
    cashCents += parseCents(Number(payment.totalCashUsd).toFixed(2));
    bsCents += parseCents(Number(payment.totalBs).toFixed(2));
    if (payment.allocations?.some((a) => a.usedForaneo)) {
      usedForaneo = true;
    }
  }
  if (cashCents <= 0n && bsCents <= 0n) return null;
  const mode: PaidBreakdownMode =
    cashCents > 0n && bsCents > 0n
      ? "MIXED"
      : cashCents > 0n
        ? "CASH_USD"
        : "BS";
  return {
    mode,
    totalCashUsd: Number(centsToDecimalString(cashCents)),
    totalBs: Number(centsToDecimalString(bsCents)),
    usedForaneo,
  };
}
export type DeliveryNoteStatusFilter =
  | "open"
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
  totalRefForaneo?: number | null;
  totalBsForaneo?: number | null;
  pendingRefBalance: number;
  pendingDivisas: number;
  paidBreakdown?: PaidBreakdown | null;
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
  priceReferencialForaneo?: string | null;
  discountType: "PERCENTAGE" | "FIXED_AMOUNT" | null;
  discountValue: string | null;
  discountLineRef: number;
  totalRef: number;
  totalDivisas: number;
  totalRefForaneo?: number | null;
  pendingRefBalance: number;
  paymentSummary?: DeliveryNoteItemPaymentSummary | null;
}

export interface DeliveryNoteDetail extends DeliveryNoteListItem {
  clientAddress: string | null;
  clientPhone: string | null;
  subtotalRef: number;
  subtotalDivisas: number;
  subtotalRefForaneo?: number | null;
  discountType: "PERCENTAGE" | "FIXED_AMOUNT" | null;
  discountValue: string | null;
  discountTotalRef: number;
  notes: string | null;
  publicSharePath?: string;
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

  const statusRaw = getParam("status")?.toLowerCase();
  const status: DeliveryNoteStatusFilter =
    statusRaw === "all" ||
    statusRaw === "pending" ||
    statusRaw === "paid" ||
    statusRaw === "overdue" ||
    statusRaw === "voided"
      ? statusRaw
      : "open";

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
  } else if (status === "open") {
    where.status = { not: "VOIDED" };
    where.pendingRefBalance = { gt: 0 };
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
// En notas abiertas (con saldo pendiente y no anuladas), Total Bolívares y la tasa BCV reflejan la tasa vigente del día;
// cuando la nota se paga, conserva la tasa BCV de la fecha en que se completó el pago; si se anula, conserva la de emisión.
function resolveDeliveryNoteBcvMetrics(
  row: {
    status: DeliveryNoteStatus;
    totalRef: { toString(): string };
    totalBs: { toString(): string };
    totalRefForaneo?: { toString(): string } | null;
    totalBsForaneo?: { toString(): string } | null;
    bcvRateSnapshot: { toString(): string };
    bcvRateDateSnapshot: string;
    payments?: Array<{
      bcvRateSnapshot: { toString(): string };
      bcvRateDateSnapshot: string;
    }>;
  },
  pendingRef: number,
  activeRate: ActiveBcvRateResult | null
): {
  totalBs: number;
  totalBsForaneo: number | null;
  bcvRate: number;
  bcvRateDate: string;
} {
  const computeForaneoBs = (rateScaled: bigint): number | null => {
    if (row.totalRefForaneo === null || row.totalRefForaneo === undefined) {
      return null;
    }
    const fCents = parseCents(row.totalRefForaneo.toString());
    const fBsCents = fCents > 0n ? convertRefCentsToBsCents(fCents, rateScaled) : 0n;
    return Number(centsToDecimalString(fBsCents));
  };

  if (row.status !== "VOIDED" && pendingRef > 0 && activeRate) {
    const totalRefCents = parseCents(row.totalRef.toString());
    const rateScaled = parseRate(activeRate.rate.value);
    const totalBsCents =
      totalRefCents > 0n ? convertRefCentsToBsCents(totalRefCents, rateScaled) : 0n;

    return {
      totalBs: Number(centsToDecimalString(totalBsCents)),
      totalBsForaneo: computeForaneoBs(rateScaled),
      bcvRate: Number(activeRate.rate.value),
      bcvRateDate: activeRate.rate.effectiveDate,
    };
  }

  if (row.status !== "VOIDED" && pendingRef <= 0 && row.payments && row.payments.length > 0) {
    const latestPayment = row.payments[0];
    const totalRefCents = parseCents(row.totalRef.toString());
    const rateStr = latestPayment.bcvRateSnapshot.toString();
    const rateScaled = parseRate(rateStr);
    const totalBsCents =
      totalRefCents > 0n ? convertRefCentsToBsCents(totalRefCents, rateScaled) : 0n;

    return {
      totalBs: Number(centsToDecimalString(totalBsCents)),
      totalBsForaneo: computeForaneoBs(rateScaled),
      bcvRate: Number(rateStr),
      bcvRateDate: latestPayment.bcvRateDateSnapshot,
    };
  }

  return {
    totalBs: Number(row.totalBs),
    totalBsForaneo:
      row.totalBsForaneo !== null && row.totalBsForaneo !== undefined
        ? Number(row.totalBsForaneo)
        : null,
    bcvRate: Number(row.bcvRateSnapshot),
    bcvRateDate: row.bcvRateDateSnapshot,
  };
}

export async function listDeliveryNotes(
  searchParams?: RawSearchParams,
  now: Date = new Date()
): Promise<DeliveryNoteListResponse> {
  const { pagination, where, filters } = parseDeliveryNoteListFilters(
    searchParams,
    now
  );
  const { skip, take } = getPrismaPagination(pagination);

  let orderBy:
    | Prisma.DeliveryNoteOrderByWithRelationInput
    | Prisma.DeliveryNoteOrderByWithRelationInput[] =
    filters.status === "open"
      ? [{ dueDate: "asc" }, { issuedAt: "desc" }]
      : { issuedAt: "desc" };
  if (pagination.sort === "sequenceNumber") {
    orderBy = { sequenceNumber: pagination.order };
  } else if (pagination.sort === "totalRef") {
    orderBy = { totalRef: pagination.order };
  } else if (pagination.sort === "clientNameSnapshot") {
    orderBy = { clientNameSnapshot: pagination.order };
  }

  const [total, rows, activeRate] = await Promise.all([
    prisma.deliveryNote.count({ where }),
    prisma.deliveryNote.findMany({
      where,
      skip,
      take,
      orderBy,
      select: {
        id: true,
        noteNumber: true,
        sequenceNumber: true,
        quoteId: true,
        quoteNumberSnapshot: true,
        clientId: true,
        clientNameSnapshot: true,
        clientRifSnapshot: true,
        totalRef: true,
        totalDivisas: true,
        totalBs: true,
        totalRefForaneo: true,
        totalBsForaneo: true,
        pendingRefBalance: true,
        bcvRateSnapshot: true,
        bcvRateDateSnapshot: true,
        status: true,
        dueDate: true,
        issuedAt: true,
        createdById: true,
        creatorNameSnapshot: true,
        voidedAt: true,
        voidReason: true,
        voidedByNameSnapshot: true,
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
          orderBy: { paidAt: "desc" },
          select: {
            paidAt: true,
            totalRefCanceled: true,
            totalCashUsd: true,
            totalBs: true,
            bcvRateSnapshot: true,
            bcvRateDateSnapshot: true,
            allocations: {
              select: {
                usedForaneo: true,
              },
            },
          },
        },
      },
    }),
    getActiveBcvRate(now),
  ]);

  const items: DeliveryNoteListItem[] = rows.map((row) => {
    const pendingRef = Number(row.pendingRefBalance);
    const totalRef = Number(row.totalRef);
    const pendingDivisas =
      row.status === "VOIDED" || pendingRef <= 0
        ? 0
        : sumPendingDivisasNumber(row.items);
    const bcvMetrics = resolveDeliveryNoteBcvMetrics(row, pendingRef, activeRate);
    const effectiveStatus = deriveDeliveryNoteStatus(
      row.status,
      pendingRef,
      row.issuedAt,
      now
    );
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
      totalBs: bcvMetrics.totalBs,
      totalRefForaneo:
        row.totalRefForaneo !== null ? Number(row.totalRefForaneo) : null,
      totalBsForaneo: bcvMetrics.totalBsForaneo,
      pendingRefBalance: pendingRef,
      pendingDivisas,
      paidBreakdown:
        effectiveStatus === "VOIDED" ? null : summarizePaidBreakdown(row.payments),
      paymentTerm: deriveDeliveryNotePaymentTerm({
        totalRef,
        issuedAt: row.issuedAt,
        payments: row.payments,
      }),
      bcvRate: bcvMetrics.bcvRate,
      bcvRateDate: bcvMetrics.bcvRateDate,
      itemsCount: row._count.items,
      status: effectiveStatus,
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

// Consulta de detalle completo de nota de entrega en 1 sola query (6.5)
async function getDeliveryNoteDetailByWhere(
  where: Prisma.DeliveryNoteWhereUniqueInput,
  now: Date = new Date()
): Promise<DeliveryNoteDetail | null> {
  const [row, activeRate] = await Promise.all([
    prisma.deliveryNote.findUnique({
      where,
      include: {
        items: { orderBy: { lineOrder: "asc" } },
        payments: {
          orderBy: { paidAt: "desc" },
          include: {
            methods: true,
            allocations: true,
          },
        },
      },
    }),
    getActiveBcvRate(now),
  ]);

  if (!row) return null;

  const pendingRef = Number(row.pendingRefBalance);
  const totalRef = Number(row.totalRef);
  const pendingDivisas =
    row.status === "VOIDED" || pendingRef <= 0
      ? 0
      : sumPendingDivisasNumber(row.items);
  const bcvMetrics = resolveDeliveryNoteBcvMetrics(row, pendingRef, activeRate);

  // Agrega asignaciones de pago por línea para mostrar cómo se canceló cada producto
  const itemDescriptionMap = new Map(
    row.items.map((item) => [item.id, item.descriptionSnapshot])
  );
  const paymentAggByItem = new Map<
    string,
    {
      cashCents: bigint;
      bsCents: bigint;
      refByBsCents: bigint;
      usedForaneo: boolean;
    }
  >();

  for (const p of row.payments) {
    for (const a of p.allocations) {
      const current = paymentAggByItem.get(a.deliveryNoteItemId) ?? {
        cashCents: 0n,
        bsCents: 0n,
        refByBsCents: 0n,
        usedForaneo: false,
      };
      current.cashCents += parseCents(Number(a.cashUsdApplied).toFixed(2));
      current.bsCents += parseCents(Number(a.bsApplied).toFixed(2));
      current.refByBsCents += parseCents(Number(a.refCanceledByBs).toFixed(2));
      if (a.usedForaneo) current.usedForaneo = true;
      paymentAggByItem.set(a.deliveryNoteItemId, current);
    }
  }

  const buildItemPaymentSummary = (
    itemId: string
  ): DeliveryNoteItemPaymentSummary | null => {
    const agg = paymentAggByItem.get(itemId);
    if (!agg) return null;
    const hasCash = agg.cashCents > 0n;
    const hasBs = agg.bsCents > 0n || agg.refByBsCents > 0n;
    if (!hasCash && !hasBs) return null;
    const mode: ItemPaymentMode =
      hasCash && hasBs
        ? "MIXED"
        : hasCash
          ? "CASH_USD"
          : agg.usedForaneo
            ? "BS_FORANEO"
            : "BS_REF";
    return {
      mode,
      cashUsdPaid: Number(centsToDecimalString(agg.cashCents)),
      bsPaid: Number(centsToDecimalString(agg.bsCents)),
      usedForaneo: agg.usedForaneo,
    };
  };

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
    subtotalRefForaneo:
      row.subtotalRefForaneo !== null ? Number(row.subtotalRefForaneo) : null,
    discountType: row.discountType,
    discountValue: row.discountValue ? row.discountValue.toString() : null,
    discountTotalRef: Number(row.discountTotalRef),
    totalRef,
    totalDivisas: Number(row.totalDivisas),
    totalBs: bcvMetrics.totalBs,
    totalRefForaneo:
      row.totalRefForaneo !== null ? Number(row.totalRefForaneo) : null,
    totalBsForaneo: bcvMetrics.totalBsForaneo,
    pendingRefBalance: pendingRef,
    pendingDivisas,
    paidBreakdown:
      row.status === "VOIDED" ? null : summarizePaidBreakdown(row.payments),
    paymentTerm: deriveDeliveryNotePaymentTerm({
      totalRef,
      issuedAt: row.issuedAt,
      payments: row.payments,
    }),
    bcvRate: bcvMetrics.bcvRate,
    bcvRateDate: bcvMetrics.bcvRateDate,
    itemsCount: row.items.length,
    status: deriveDeliveryNoteStatus(row.status, pendingRef, row.issuedAt, now),
    dueDate: row.dueDate,
    notes: row.notes ?? null,
    publicSharePath: trySignPublicDocPath("delivery_note", row.noteNumber),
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
      priceReferencialForaneo:
        item.priceRefForaneoSnapshot !== null
          ? Number(item.priceRefForaneoSnapshot).toFixed(2)
          : null,
      discountType: item.discountType,
      discountValue: item.discountValue ? item.discountValue.toString() : null,
      discountLineRef: Number(item.discountLineRef),
      totalRef: Number(item.totalRef),
      totalDivisas: Number(item.totalDivisas),
      totalRefForaneo:
        item.totalRefForaneo !== null ? Number(item.totalRefForaneo) : null,
      pendingRefBalance: Number(item.pendingRefBalance),
      paymentSummary:
        row.status === "VOIDED" ? null : buildItemPaymentSummary(item.id),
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
      allocations: p.allocations.map((a) => ({
        deliveryNoteItemId: a.deliveryNoteItemId,
        description: itemDescriptionMap.get(a.deliveryNoteItemId) ?? "",
        cashUsdApplied: Number(a.cashUsdApplied),
        bsApplied: Number(a.bsApplied),
        usedForaneo: a.usedForaneo,
        refCanceledByCash: Number(a.refCanceledByCash),
        refCanceledByBs: Number(a.refCanceledByBs),
        totalRefCanceled: Number(a.totalRefCanceled),
      })),
    })),
  };
}

export async function getDeliveryNoteDetail(
  id: string,
  now: Date = new Date()
): Promise<DeliveryNoteDetail | null> {
  return getDeliveryNoteDetailByWhere({ id }, now);
}

export async function getDeliveryNoteDetailByNumber(
  noteNumber: string,
  now: Date = new Date()
): Promise<DeliveryNoteDetail | null> {
  return getDeliveryNoteDetailByWhere({ noteNumber }, now);
}
