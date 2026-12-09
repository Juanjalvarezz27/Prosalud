import { Prisma, type PaymentMethodType } from "../../generated/prisma/client.ts";
import {
  addCaracasDays,
  formatCalendarDateIso,
  formatCaracasIsoDate,
  getCaracasCalendarDate,
  getCreditDaysRemaining,
} from "../dates.ts";
import {
  deriveDeliveryNoteStatus,
  summarizePaidBreakdown,
  type DeliveryNoteEffectiveStatus,
  type PaidBreakdown,
} from "../delivery-notes/queries.ts";
import { sumPendingDivisasCents, sumPendingDivisasNumber } from "../delivery-notes/balances.ts";
import {
  calculateCashUsdNeededForRemainingRef,
  parseCents,
} from "../money.ts";
import {
  buildPaginatedResult,
  getPrismaPagination,
  parsePaginationParams,
  type PaginatedResult,
  type RawSearchParams,
} from "../pagination.ts";
import { prisma } from "../prisma.ts";

export type ReceivableFilterBucket = "all" | "overdue" | "due_soon";

export interface ReceivableItem {
  id: string;
  noteNumber: string;
  clientId: string | null;
  clientName: string;
  clientRif: string | null;
  totalRef: number;
  pendingRefBalance: number;
  pendingDivisas?: number;
  issuedAt: string;
  dueDate: string;
  daysRemaining: number;
  status: DeliveryNoteEffectiveStatus;
  creatorName: string;
}

export interface ReceivablesSummary {
  totalReceivableRef: number;
  totalReceivableDivisas: number;
  totalOverdueRef: number;
  totalOverdueDivisas: number;
  openCount: number;
  overdueCount: number;
  dueSoonCount: number;
}

export interface ReceivablesResponse extends PaginatedResult<ReceivableItem> {
  summary: ReceivablesSummary;
  filters: {
    q: string;
    bucket: ReceivableFilterBucket;
    clientId?: string;
  };
}

export interface ClientReceivableGroup {
  key: string;
  clientId: string | null;
  clientName: string;
  clientRif: string | null;
  clientPhone: string | null;
  totalPendingRef: number;
  totalPendingDivisas: number;
  overduePendingRef: number;
  openNotesCount: number;
  overdueNotesCount: number;
  dueSoonNotesCount: number;
  earliestDueDate: string;
  minDaysRemaining: number;
  notes: ReceivableItem[];
}

export interface ClientReceivablesResponse extends PaginatedResult<ClientReceivableGroup> {
  summary: ReceivablesSummary;
  filters: {
    q: string;
    bucket: ReceivableFilterBucket;
  };
}

export interface ClientAccountSummary {
  totalPendingRef: number;
  totalPendingDivisas: number;
  overduePendingRef: number;
  overduePendingDivisas: number;
  pendingCount: number;
  overdueCount: number;
  paidCount: number;
  notes: Array<{
    id: string;
    noteNumber: string;
    status: DeliveryNoteEffectiveStatus;
    totalRef: number;
    totalDivisas: number;
    pendingRefBalance: number;
    pendingDivisas: number;
    paidBreakdown?: PaidBreakdown | null;
    dueDate: string;
    issuedAt: string;
  }>;
  payments: Array<{
    id: string;
    deliveryNoteId: string;
    noteNumber: string;
    paidAt: string;
    totalRefCanceled: number;
    totalCashUsd: number;
    totalBs: number;
    creatorName: string;
    methods: Array<{
      id: string;
      method: PaymentMethodType;
      amount: number;
      reference: string | null;
    }>;
  }>;
  quotes: Array<{
    id: string;
    quoteNumber: string;
    totalRef: number;
    totalDivisas: number;
    createdAt: string;
    isConverted: boolean;
    convertedToNoteNumber: string | null;
  }>;
}

// Calcula exactamente por línea el saldo total y vencido en efectivo $ de las notas abiertas en SQL (5.6 / R16)
async function getOpenReceivablesDivisasTotals(todayIso: string): Promise<{
  totalReceivableDivisas: number;
  totalOverdueDivisas: number;
}> {
  const rows = await prisma.$queryRaw<
    Array<{
      totalCents: string;
      overdueCents: string;
    }>
  >(Prisma.sql`
    WITH item_divisas AS (
      SELECT
        dn."dueDate",
        CASE
          WHEN i."pendingRefBalance" <= 0 OR i."totalRef" <= 0 THEN 0::numeric
          ELSE FLOOR(
            (
              ((i."pendingRefBalance" * 100)::numeric(30, 0) * (i."totalDivisas" * 100)::numeric(30, 0) * 2)
              + (i."totalRef" * 100)::numeric(30, 0)
            ) / ((i."totalRef" * 100)::numeric(30, 0) * 2)
          )
        END AS "pendingDivisasCents"
      FROM "DeliveryNoteItem" i
      INNER JOIN "DeliveryNote" dn ON dn."id" = i."deliveryNoteId"
      WHERE i."pendingRefBalance" > 0
        AND dn."status" <> 'VOIDED'::"DeliveryNoteStatus"
        AND dn."pendingRefBalance" > 0
    )
    SELECT
      COALESCE(SUM("pendingDivisasCents"), 0)::bigint::text AS "totalCents",
      COALESCE(SUM("pendingDivisasCents") FILTER (WHERE "dueDate" < ${todayIso}), 0)::bigint::text AS "overdueCents"
    FROM item_divisas
  `);

  const row = rows[0];
  return {
    totalReceivableDivisas: Number(BigInt(row?.totalCents ?? "0")) / 100,
    totalOverdueDivisas: Number(BigInt(row?.overdueCents ?? "0")) / 100,
  };
}

// Panel paginado de cuentas por cobrar excluyendo notas anuladas (7.9 / R11)
export async function listReceivables(
  searchParams?: RawSearchParams,
  now: Date = new Date()
): Promise<ReceivablesResponse> {
  const pagination = parsePaginationParams(searchParams, {
    defaultPageSize: 20,
    maxPageSize: 100,
    defaultSort: "dueDate",
    defaultOrder: "asc",
    allowedSorts: ["dueDate", "pendingRefBalance", "issuedAt"],
  });

  const getParam = (k: string) => {
    if (!searchParams) return undefined;
    if (searchParams instanceof URLSearchParams) return searchParams.get(k) ?? undefined;
    const val = (searchParams as Record<string, string | string[] | undefined>)[k];
    return Array.isArray(val) ? val[0] : val;
  };

  const bucketRaw = getParam("bucket");
  const bucket: ReceivableFilterBucket =
    bucketRaw === "overdue" || bucketRaw === "due_soon" ? bucketRaw : "all";
  const clientId = getParam("clientId")?.trim() || undefined;

  const todayCal = getCaracasCalendarDate(now);
  const todayIso = formatCaracasIsoDate(now);
  const in3DaysIso = formatCalendarDateIso(addCaracasDays(todayCal, 3));

  const baseOpenWhere: Prisma.DeliveryNoteWhereInput = {
    status: { not: "VOIDED" },
    pendingRefBalance: { gt: 0 },
  };

  const where: Prisma.DeliveryNoteWhereInput = { ...baseOpenWhere };

  if (bucket === "overdue") {
    where.dueDate = { lt: todayIso };
  } else if (bucket === "due_soon") {
    where.dueDate = { gte: todayIso, lte: in3DaysIso };
  }

  if (clientId) {
    where.clientId = clientId;
  }

  if (pagination.q) {
    const q = pagination.q.trim();
    where.OR = [
      { noteNumber: { contains: q, mode: "insensitive" } },
      { clientNameSnapshot: { contains: q, mode: "insensitive" } },
      { clientRifSnapshot: { contains: q, mode: "insensitive" } },
    ];
  }

  const { skip, take } = getPrismaPagination(pagination);

  let orderBy: Prisma.DeliveryNoteOrderByWithRelationInput[] = [
    { dueDate: pagination.order },
    { sequenceNumber: "asc" },
  ];
  if (pagination.sort === "pendingRefBalance") {
    orderBy = [{ pendingRefBalance: pagination.order }];
  } else if (pagination.sort === "issuedAt") {
    orderBy = [{ issuedAt: pagination.order }];
  }

  const [total, rows, openAgg, overdueAgg, dueSoonCount, divisasTotals] = await Promise.all([
    prisma.deliveryNote.count({ where }),
    prisma.deliveryNote.findMany({
      where,
      skip,
      take,
      orderBy,
      include: {
        items: {
          where: { pendingRefBalance: { gt: 0 } },
          select: {
            totalRef: true,
            totalDivisas: true,
            pendingRefBalance: true,
          },
        },
      },
    }),
    prisma.deliveryNote.aggregate({
      where: baseOpenWhere,
      _sum: { pendingRefBalance: true },
      _count: { id: true },
    }),
    prisma.deliveryNote.aggregate({
      where: { ...baseOpenWhere, dueDate: { lt: todayIso } },
      _sum: { pendingRefBalance: true },
      _count: { id: true },
    }),
    prisma.deliveryNote.count({
      where: { ...baseOpenWhere, dueDate: { gte: todayIso, lte: in3DaysIso } },
    }),
    getOpenReceivablesDivisasTotals(todayIso),
  ]);

  const items: ReceivableItem[] = rows.map((row) => {
    const pendingRef = Number(row.pendingRefBalance);
    return {
      id: row.id,
      noteNumber: row.noteNumber,
      clientId: row.clientId,
      clientName: row.clientNameSnapshot,
      clientRif: row.clientRifSnapshot,
      totalRef: Number(row.totalRef),
      pendingRefBalance: pendingRef,
      pendingDivisas: sumPendingDivisasNumber(row.items),
      issuedAt: row.issuedAt.toISOString(),
      dueDate: row.dueDate,
      daysRemaining: getCreditDaysRemaining(row.issuedAt, now),
      status: deriveDeliveryNoteStatus(row.status, pendingRef, row.issuedAt, now),
      creatorName: row.creatorNameSnapshot,
    };
  });

  return {
    ...buildPaginatedResult({
      items,
      total,
      page: pagination.page,
      pageSize: pagination.pageSize,
    }),
    summary: {
      totalReceivableRef: Number(openAgg._sum.pendingRefBalance ?? 0),
      totalReceivableDivisas: divisasTotals.totalReceivableDivisas,
      totalOverdueRef: Number(overdueAgg._sum.pendingRefBalance ?? 0),
      totalOverdueDivisas: divisasTotals.totalOverdueDivisas,
      openCount: openAgg._count.id,
      overdueCount: overdueAgg._count.id,
      dueSoonCount,
    },
    filters: {
      q: pagination.q,
      bucket,
      clientId,
    },
  };
}

// Panel paginado de cuentas por cobrar agrupado en SQL por cliente deudor (7.9)
export async function listClientReceivables(
  searchParams?: RawSearchParams,
  now: Date = new Date()
): Promise<ClientReceivablesResponse> {
  const pagination = parsePaginationParams(searchParams, {
    defaultPageSize: 20,
    maxPageSize: 100,
    defaultSort: "dueDate",
    defaultOrder: "asc",
    allowedSorts: ["dueDate", "pendingRefBalance"],
  });

  const getParam = (k: string) => {
    if (!searchParams) return undefined;
    if (searchParams instanceof URLSearchParams) return searchParams.get(k) ?? undefined;
    const val = (searchParams as Record<string, string | string[] | undefined>)[k];
    return Array.isArray(val) ? val[0] : val;
  };

  const bucketRaw = getParam("bucket");
  const bucket: ReceivableFilterBucket =
    bucketRaw === "overdue" || bucketRaw === "due_soon" ? bucketRaw : "all";

  const todayCal = getCaracasCalendarDate(now);
  const todayIso = formatCaracasIsoDate(now);
  const in3DaysIso = formatCalendarDateIso(addCaracasDays(todayCal, 3));

  const baseOpenWhere: Prisma.DeliveryNoteWhereInput = {
    status: { not: "VOIDED" },
    pendingRefBalance: { gt: 0 },
  };

  const bucketSql =
    bucket === "overdue"
      ? Prisma.sql`AND "dueDate" < ${todayIso}`
      : bucket === "due_soon"
        ? Prisma.sql`AND "dueDate" >= ${todayIso} AND "dueDate" <= ${in3DaysIso}`
        : Prisma.empty;

  const trimmedQ = pagination.q.trim();
  const likeQ = `%${trimmedQ}%`;
  const searchSql = trimmedQ
    ? Prisma.sql`AND ("noteNumber" ILIKE ${likeQ} OR "clientNameSnapshot" ILIKE ${likeQ} OR COALESCE("clientRifSnapshot", '') ILIKE ${likeQ})`
    : Prisma.empty;

  const orderDir = pagination.order === "desc" ? Prisma.raw("DESC") : Prisma.raw("ASC");
  const orderSql =
    pagination.sort === "pendingRefBalance"
      ? Prisma.sql`ORDER BY SUM("pendingRefBalance") ${orderDir}, MIN("dueDate") ASC`
      : Prisma.sql`ORDER BY MIN("dueDate") ${orderDir}, MAX("clientNameSnapshot") ASC`;

  const { skip, take } = getPrismaPagination(pagination);

  interface ClientGroupRow {
    groupKey: string;
    clientId: string | null;
    clientName: string;
    clientRif: string | null;
    totalPendingRef: number;
    earliestDueDate: string;
    openNotesCount: number;
    totalGroups: number;
  }

  const [groupRows, openAgg, overdueAgg, dueSoonCount, divisasTotals] = await Promise.all([
    prisma.$queryRaw<ClientGroupRow[]>(Prisma.sql`
      SELECT
        COALESCE("clientId", 'name:' || LOWER(TRIM("clientNameSnapshot"))) AS "groupKey",
        MAX("clientId") AS "clientId",
        MAX("clientNameSnapshot") AS "clientName",
        MAX("clientRifSnapshot") AS "clientRif",
        SUM("pendingRefBalance")::double precision AS "totalPendingRef",
        MIN("dueDate") AS "earliestDueDate",
        COUNT(*)::int AS "openNotesCount",
        COUNT(*) OVER()::int AS "totalGroups"
      FROM "DeliveryNote"
      WHERE "status" <> 'VOIDED'
        AND "pendingRefBalance" > 0
        ${bucketSql}
        ${searchSql}
      GROUP BY 1
      ${orderSql}
      LIMIT ${take} OFFSET ${skip}
    `),
    prisma.deliveryNote.aggregate({
      where: baseOpenWhere,
      _sum: { pendingRefBalance: true },
      _count: { id: true },
    }),
    prisma.deliveryNote.aggregate({
      where: { ...baseOpenWhere, dueDate: { lt: todayIso } },
      _sum: { pendingRefBalance: true },
      _count: { id: true },
    }),
    prisma.deliveryNote.count({
      where: { ...baseOpenWhere, dueDate: { gte: todayIso, lte: in3DaysIso } },
    }),
    getOpenReceivablesDivisasTotals(todayIso),
  ]);

  let totalGroups = groupRows[0]?.totalGroups ?? 0;
  if (groupRows.length === 0 && skip > 0) {
    const countRows = await prisma.$queryRaw<Array<{ totalGroups: number }>>(Prisma.sql`
      SELECT COUNT(DISTINCT COALESCE("clientId", 'name:' || LOWER(TRIM("clientNameSnapshot"))))::int AS "totalGroups"
      FROM "DeliveryNote"
      WHERE "status" <> 'VOIDED'
        AND "pendingRefBalance" > 0
        ${bucketSql}
        ${searchSql}
    `);
    totalGroups = countRows[0]?.totalGroups ?? 0;
  }

  const groupsMap = new Map<string, ClientReceivableGroup>();
  const pageClientIds: string[] = [];
  const pageFallbackNames: string[] = [];

  for (const row of groupRows) {
    if (row.clientId) {
      pageClientIds.push(row.clientId);
    } else {
      pageFallbackNames.push(row.clientName.trim().toLowerCase());
    }
    groupsMap.set(row.groupKey, {
      key: row.groupKey,
      clientId: row.clientId,
      clientName: row.clientName,
      clientRif: row.clientRif,
      clientPhone: null,
      totalPendingRef: Number(row.totalPendingRef.toFixed(2)),
      totalPendingDivisas: 0,
      overduePendingRef: 0,
      openNotesCount: row.openNotesCount,
      overdueNotesCount: 0,
      dueSoonNotesCount: 0,
      earliestDueDate: row.earliestDueDate,
      minDaysRemaining: Number.POSITIVE_INFINITY,
      notes: [],
    });
  }

  // Solo consulta las notas de los clientes visibles en esta página
  if (groupRows.length > 0) {
    const notesWhere: Prisma.DeliveryNoteWhereInput = { ...baseOpenWhere };
    if (bucket === "overdue") {
      notesWhere.dueDate = { lt: todayIso };
    } else if (bucket === "due_soon") {
      notesWhere.dueDate = { gte: todayIso, lte: in3DaysIso };
    }

    const clientOr: Prisma.DeliveryNoteWhereInput[] = [];
    if (pageClientIds.length > 0) {
      clientOr.push({ clientId: { in: pageClientIds } });
    }
    for (const name of groupRows.filter((g) => !g.clientId).map((g) => g.clientName.trim())) {
      clientOr.push({
        AND: [
          { clientId: null },
          { clientNameSnapshot: { equals: name, mode: "insensitive" } },
        ],
      });
    }
    if (trimmedQ) {
      notesWhere.AND = [
        { OR: clientOr },
        {
          OR: [
            { noteNumber: { contains: trimmedQ, mode: "insensitive" } },
            { clientNameSnapshot: { contains: trimmedQ, mode: "insensitive" } },
            { clientRifSnapshot: { contains: trimmedQ, mode: "insensitive" } },
          ],
        },
      ];
    } else {
      notesWhere.OR = clientOr;
    }

    const noteRows = await prisma.deliveryNote.findMany({
      where: notesWhere,
      orderBy: [{ dueDate: "asc" }, { sequenceNumber: "asc" }],
      include: {
        items: {
          where: { pendingRefBalance: { gt: 0 } },
          select: {
            totalRef: true,
            totalDivisas: true,
            pendingRefBalance: true,
          },
        },
      },
    });

    for (const row of noteRows) {
      const key = row.clientId ?? `name:${row.clientNameSnapshot.trim().toLowerCase()}`;
      const group = groupsMap.get(key);
      if (!group) continue;

      if (!group.clientPhone && row.clientPhoneSnapshot) {
        group.clientPhone = row.clientPhoneSnapshot;
      }

      const pendingRef = Number(row.pendingRefBalance);
      const pendingDivisasCents = row.items.reduce(
        (acc, item) =>
          acc +
          calculateCashUsdNeededForRemainingRef({
            lineRemainingRefCents: parseCents(item.pendingRefBalance.toString()),
            lineTotalRefCents: parseCents(item.totalRef.toString()),
            lineTotalDivisasCents: parseCents(item.totalDivisas.toString()),
          }),
        0n
      );
      const pendingDivisas = Number(pendingDivisasCents) / 100;
      group.totalPendingDivisas = Number(
        (group.totalPendingDivisas + pendingDivisas).toFixed(2)
      );

      const daysRemaining = getCreditDaysRemaining(row.issuedAt, now);
      const status = deriveDeliveryNoteStatus(row.status, pendingRef, row.issuedAt, now);
      if (daysRemaining < 0) {
        group.overduePendingRef = Number((group.overduePendingRef + pendingRef).toFixed(2));
        group.overdueNotesCount += 1;
      } else if (daysRemaining <= 3) {
        group.dueSoonNotesCount += 1;
      }
      if (daysRemaining < group.minDaysRemaining) {
        group.minDaysRemaining = daysRemaining;
      }
      group.notes.push({
        id: row.id,
        noteNumber: row.noteNumber,
        clientId: row.clientId,
        clientName: row.clientNameSnapshot,
        clientRif: row.clientRifSnapshot,
        totalRef: Number(row.totalRef),
        pendingRefBalance: pendingRef,
        pendingDivisas,
        issuedAt: row.issuedAt.toISOString(),
        dueDate: row.dueDate,
        daysRemaining,
        status,
        creatorName: row.creatorNameSnapshot,
      });
    }

    for (const group of groupsMap.values()) {
      if (!Number.isFinite(group.minDaysRemaining)) {
        group.minDaysRemaining = 0;
      }
    }
  }

  return {
    ...buildPaginatedResult({
      items: Array.from(groupsMap.values()),
      total: totalGroups,
      page: pagination.page,
      pageSize: pagination.pageSize,
    }),
    summary: {
      totalReceivableRef: Number(openAgg._sum.pendingRefBalance ?? 0),
      totalReceivableDivisas: divisasTotals.totalReceivableDivisas,
      totalOverdueRef: Number(overdueAgg._sum.pendingRefBalance ?? 0),
      totalOverdueDivisas: divisasTotals.totalOverdueDivisas,
      openCount: openAgg._count.id,
      overdueCount: overdueAgg._count.id,
      dueSoonCount,
    },
    filters: {
      q: pagination.q,
      bucket,
    },
  };
}

// Estado de cuenta e historial de compras/pagos para la ficha del cliente (7.8)
export async function getClientAccountSummary(
  clientId: string,
  now: Date = new Date()
): Promise<ClientAccountSummary> {
  const [notesRows, paymentRows, quoteRows] = await Promise.all([
    prisma.deliveryNote.findMany({
      where: { clientId },
      orderBy: { issuedAt: "desc" },
      take: 50,
      select: {
        id: true,
        noteNumber: true,
        status: true,
        totalRef: true,
        totalDivisas: true,
        pendingRefBalance: true,
        dueDate: true,
        issuedAt: true,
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
            totalCashUsd: true,
            totalBs: true,
          },
        },
      },
    }),
    prisma.payment.findMany({
      where: {
        deliveryNote: {
          clientId,
          status: { not: "VOIDED" },
        },
      },
      orderBy: { paidAt: "desc" },
      take: 50,
      include: {
        methods: true,
        deliveryNote: { select: { noteNumber: true } },
      },
    }),
    prisma.quote.findMany({
      where: { clientId },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: {
        id: true,
        quoteNumber: true,
        totalRef: true,
        totalDivisas: true,
        createdAt: true,
        convertedAt: true,
        convertedToNoteNumber: true,
      },
    }),
  ]);

  let totalPendingRef = 0;
  let totalPendingDivisas = 0;
  let overduePendingRef = 0;
  let overduePendingDivisas = 0;
  let pendingCount = 0;
  let overdueCount = 0;
  let paidCount = 0;

  const notes = notesRows.map((row) => {
    const pendingRef = Number(row.pendingRefBalance);
    const status = deriveDeliveryNoteStatus(row.status, pendingRef, row.issuedAt, now);
    const pendingDivisas =
      status === "VOIDED" || pendingRef <= 0
        ? 0
        : sumPendingDivisasNumber(row.items);

    if (status === "PENDING") {
      totalPendingRef += pendingRef;
      totalPendingDivisas += pendingDivisas;
      pendingCount += 1;
    } else if (status === "OVERDUE") {
      totalPendingRef += pendingRef;
      totalPendingDivisas += pendingDivisas;
      overduePendingRef += pendingRef;
      overduePendingDivisas += pendingDivisas;
      overdueCount += 1;
    } else if (status === "PAID") {
      paidCount += 1;
    }

    return {
      id: row.id,
      noteNumber: row.noteNumber,
      status,
      totalRef: Number(row.totalRef),
      totalDivisas: Number(row.totalDivisas),
      pendingRefBalance: pendingRef,
      pendingDivisas,
      paidBreakdown:
        status === "VOIDED" ? null : summarizePaidBreakdown(row.payments),
      dueDate: row.dueDate,
      issuedAt: row.issuedAt.toISOString(),
    };
  });

  const payments = paymentRows.map((p) => ({
    id: p.id,
    deliveryNoteId: p.deliveryNoteId,
    noteNumber: p.deliveryNote.noteNumber,
    paidAt: p.paidAt.toISOString(),
    totalRefCanceled: Number(p.totalRefCanceled),
    totalCashUsd: Number(p.totalCashUsd),
    totalBs: Number(p.totalBs),
    creatorName: p.creatorNameSnapshot,
    methods: p.methods.map((m) => ({
      id: m.id,
      method: m.method,
      amount: Number(m.amount),
      reference: m.reference,
    })),
  }));

  const quotes = quoteRows.map((q) => ({
    id: q.id,
    quoteNumber: q.quoteNumber,
    totalRef: Number(q.totalRef),
    totalDivisas: Number(q.totalDivisas),
    createdAt: q.createdAt.toISOString(),
    isConverted: Boolean(q.convertedAt),
    convertedToNoteNumber: q.convertedToNoteNumber,
  }));

  return {
    totalPendingRef: Number(totalPendingRef.toFixed(2)),
    totalPendingDivisas: Number(totalPendingDivisas.toFixed(2)),
    overduePendingRef: Number(overduePendingRef.toFixed(2)),
    overduePendingDivisas: Number(overduePendingDivisas.toFixed(2)),
    pendingCount,
    overdueCount,
    paidCount,
    notes,
    payments,
    quotes,
  };
}
