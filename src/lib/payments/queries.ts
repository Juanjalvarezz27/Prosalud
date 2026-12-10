import { Prisma, type PaymentMethodType } from "../../generated/prisma/client.ts";
import {
  addCaracasDays,
  formatCalendarDateIso,
  formatCaracasIsoDate,
  getCaracasCalendarDate,
  getCaracasMonthRange,
  getCreditDaysRemaining,
} from "../dates.ts";
import {
  deriveDeliveryNoteStatus,
  summarizePaidBreakdown,
  type DeliveryNoteEffectiveStatus,
  type PaidBreakdown,
} from "../delivery-notes/queries.ts";
import { sumPendingDivisasNumber } from "../delivery-notes/balances.ts";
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
  totalCollectedCashUsd: number;
  totalCollectedBs: number;
  totalCollectedRef: number;
  collectedCount: number;
  collectedMonthKey: string;
  collectedMonthLabel: string;
  isCurrentCollectedMonth: boolean;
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

const SHORT_MONTH_NAMES_ES = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
];

function resolveCollectedMonth(
  rawMonth: string | undefined,
  todayCal: { year: number; month: number }
) {
  let year = todayCal.year;
  let month = todayCal.month;

  if (rawMonth && /^\d{4}-\d{2}$/.test(rawMonth.trim())) {
    const [yStr, mStr] = rawMonth.trim().split("-");
    const parsedYear = Number(yStr);
    const parsedMonth = Number(mStr);
    if (
      parsedYear >= 2020 &&
      parsedMonth >= 1 &&
      parsedMonth <= 12 &&
      (parsedYear < todayCal.year ||
        (parsedYear === todayCal.year && parsedMonth <= todayCal.month))
    ) {
      year = parsedYear;
      month = parsedMonth;
    }
  }

  const { start, endExclusive } = getCaracasMonthRange(year, month);
  const monthKey = `${year}-${String(month).padStart(2, "0")}`;
  const currentMonthKey = `${todayCal.year}-${String(todayCal.month).padStart(2, "0")}`;
  const monthLabel = `${SHORT_MONTH_NAMES_ES[month - 1]} ${year}`;

  return {
    start,
    endExclusive,
    monthKey,
    monthLabel,
    isCurrentMonth: monthKey === currentMonthKey,
  };
}

// Consolida el resumen global de cuentas por cobrar en 1 sola consulta SQL (5.6 / R16)
async function getOpenReceivablesSummary(
  todayIso: string,
  in3DaysIso: string,
  collectedMonth: ReturnType<typeof resolveCollectedMonth>
): Promise<ReceivablesSummary> {
  const [rows, collectedRows] = await Promise.all([
    prisma.$queryRaw<
      Array<{
        totalReceivableRef: string;
        totalOverdueRef: string;
        totalReceivableDivisasCents: string;
        totalOverdueDivisasCents: string;
        openCount: number;
        overdueCount: number;
        dueSoonCount: number;
      }>
    >(Prisma.sql`
      WITH open_notes AS (
        SELECT
          dn."id",
          dn."dueDate",
          dn."pendingRefBalance"
        FROM "DeliveryNote" dn
        WHERE dn."status" <> 'VOIDED'::"DeliveryNoteStatus"
          AND dn."pendingRefBalance" > 0
      ),
      open_item_divisas AS (
        SELECT
          i."deliveryNoteId",
          COALESCE(SUM(
            CASE
              WHEN i."pendingRefBalance" <= 0 OR i."totalRef" <= 0 THEN 0::numeric
              ELSE FLOOR(
                (
                  ((i."pendingRefBalance" * 100)::numeric(30, 0) * (i."totalDivisas" * 100)::numeric(30, 0) * 2)
                  + (i."totalRef" * 100)::numeric(30, 0)
                ) / ((i."totalRef" * 100)::numeric(30, 0) * 2)
              )
            END
          ), 0)::bigint AS "pendingDivisasCents"
        FROM open_notes onote
        INNER JOIN "DeliveryNoteItem" i ON i."deliveryNoteId" = onote."id"
        WHERE i."pendingRefBalance" > 0
        GROUP BY i."deliveryNoteId"
      )
      SELECT
        COALESCE(SUM(onote."pendingRefBalance"), 0)::text AS "totalReceivableRef",
        COALESCE(SUM(onote."pendingRefBalance") FILTER (WHERE onote."dueDate" < ${todayIso}), 0)::text AS "totalOverdueRef",
        COALESCE(SUM(COALESCE(oid."pendingDivisasCents", 0)), 0)::bigint::text AS "totalReceivableDivisasCents",
        COALESCE(SUM(COALESCE(oid."pendingDivisasCents", 0)) FILTER (WHERE onote."dueDate" < ${todayIso}), 0)::bigint::text AS "totalOverdueDivisasCents",
        COUNT(*)::int AS "openCount",
        COUNT(*) FILTER (WHERE onote."dueDate" < ${todayIso})::int AS "overdueCount",
        COUNT(*) FILTER (WHERE onote."dueDate" >= ${todayIso} AND onote."dueDate" <= ${in3DaysIso})::int AS "dueSoonCount"
      FROM open_notes onote
      LEFT JOIN open_item_divisas oid ON oid."deliveryNoteId" = onote."id"
    `),
    prisma.$queryRaw<
      Array<{
        cashUsdCents: string;
        bsCents: string;
        refCents: string;
        paymentsCount: number;
      }>
    >(Prisma.sql`
      SELECT
        COALESCE(SUM(ROUND(p."totalCashUsd" * 100)::bigint), 0)::text AS "cashUsdCents",
        COALESCE(SUM(ROUND(p."totalBs" * 100)::bigint), 0)::text AS "bsCents",
        COALESCE(SUM(ROUND(p."totalRefCanceled" * 100)::bigint), 0)::text AS "refCents",
        COUNT(*)::int AS "paymentsCount"
      FROM "Payment" p
      INNER JOIN "DeliveryNote" dn ON dn."id" = p."deliveryNoteId"
      WHERE dn."status" <> 'VOIDED'::"DeliveryNoteStatus"
        AND p."paidAt" >= ${collectedMonth.start}
        AND p."paidAt" < ${collectedMonth.endExclusive}
    `),
  ]);

  const row = rows[0];
  const collectedRow = collectedRows[0];
  return {
    totalReceivableRef: Number(row?.totalReceivableRef ?? 0),
    totalReceivableDivisas: Number(BigInt(row?.totalReceivableDivisasCents ?? "0")) / 100,
    totalOverdueRef: Number(row?.totalOverdueRef ?? 0),
    totalOverdueDivisas: Number(BigInt(row?.totalOverdueDivisasCents ?? "0")) / 100,
    totalCollectedCashUsd: Number(BigInt(collectedRow?.cashUsdCents ?? "0")) / 100,
    totalCollectedBs: Number(BigInt(collectedRow?.bsCents ?? "0")) / 100,
    totalCollectedRef: Number(BigInt(collectedRow?.refCents ?? "0")) / 100,
    collectedCount: Number(collectedRow?.paymentsCount ?? 0),
    collectedMonthKey: collectedMonth.monthKey,
    collectedMonthLabel: collectedMonth.monthLabel,
    isCurrentCollectedMonth: collectedMonth.isCurrentMonth,
    openCount: Number(row?.openCount ?? 0),
    overdueCount: Number(row?.overdueCount ?? 0),
    dueSoonCount: Number(row?.dueSoonCount ?? 0),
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

  const [total, rows, summary] = await Promise.all([
    prisma.deliveryNote.count({ where }),
    prisma.deliveryNote.findMany({
      where,
      skip,
      take,
      orderBy,
      select: {
        id: true,
        noteNumber: true,
        clientId: true,
        clientNameSnapshot: true,
        clientRifSnapshot: true,
        totalRef: true,
        pendingRefBalance: true,
        issuedAt: true,
        dueDate: true,
        status: true,
        creatorNameSnapshot: true,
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
    getOpenReceivablesSummary(
      todayIso,
      in3DaysIso,
      resolveCollectedMonth(getParam("collectedMonth"), todayCal)
    ),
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
    summary,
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

  const [groupRows, summary] = await Promise.all([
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
    getOpenReceivablesSummary(
      todayIso,
      in3DaysIso,
      resolveCollectedMonth(getParam("collectedMonth"), todayCal)
    ),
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
      select: {
        id: true,
        noteNumber: true,
        clientId: true,
        clientNameSnapshot: true,
        clientRifSnapshot: true,
        clientPhoneSnapshot: true,
        totalRef: true,
        pendingRefBalance: true,
        issuedAt: true,
        dueDate: true,
        status: true,
        creatorNameSnapshot: true,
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
    summary,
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
  const todayIso = formatCaracasIsoDate(now);

  const [summaryRows, notesRows, paymentRows, quoteRows] = await Promise.all([
    prisma.$queryRaw<
      Array<{
        totalPendingRef: string;
        totalPendingDivisasCents: string;
        overduePendingRef: string;
        overduePendingDivisasCents: string;
        pendingCount: number;
        overdueCount: number;
        paidCount: number;
      }>
    >(Prisma.sql`
      WITH client_notes AS (
        SELECT
          dn."id",
          dn."pendingRefBalance",
          dn."dueDate",
          (dn."pendingRefBalance" > 0 AND dn."dueDate" < ${todayIso}) AS "isOverdue",
          (dn."pendingRefBalance" > 0 AND dn."dueDate" >= ${todayIso}) AS "isPending",
          (dn."pendingRefBalance" <= 0) AS "isPaid"
        FROM "DeliveryNote" dn
        WHERE dn."clientId" = ${clientId}
          AND dn."status" <> 'VOIDED'::"DeliveryNoteStatus"
      ),
      open_item_divisas AS (
        SELECT
          cn."id" AS "noteId",
          COALESCE(SUM(
            CASE
              WHEN i."pendingRefBalance" <= 0 OR i."totalRef" <= 0 THEN 0::numeric
              ELSE FLOOR(
                (
                  ((i."pendingRefBalance" * 100)::numeric(30, 0) * (i."totalDivisas" * 100)::numeric(30, 0) * 2)
                  + (i."totalRef" * 100)::numeric(30, 0)
                ) / ((i."totalRef" * 100)::numeric(30, 0) * 2)
              )
            END
          ), 0)::bigint AS "pendingDivisasCents"
        FROM client_notes cn
        INNER JOIN "DeliveryNoteItem" i ON i."deliveryNoteId" = cn."id"
        WHERE cn."pendingRefBalance" > 0
          AND i."pendingRefBalance" > 0
        GROUP BY cn."id"
      )
      SELECT
        COALESCE(SUM(cn."pendingRefBalance") FILTER (WHERE cn."pendingRefBalance" > 0), 0)::text AS "totalPendingRef",
        COALESCE(SUM(oid."pendingDivisasCents") FILTER (WHERE cn."pendingRefBalance" > 0), 0)::bigint::text AS "totalPendingDivisasCents",
        COALESCE(SUM(cn."pendingRefBalance") FILTER (WHERE cn."isOverdue"), 0)::text AS "overduePendingRef",
        COALESCE(SUM(oid."pendingDivisasCents") FILTER (WHERE cn."isOverdue"), 0)::bigint::text AS "overduePendingDivisasCents",
        COUNT(*) FILTER (WHERE cn."isPending")::int AS "pendingCount",
        COUNT(*) FILTER (WHERE cn."isOverdue")::int AS "overdueCount",
        COUNT(*) FILTER (WHERE cn."isPaid")::int AS "paidCount"
      FROM client_notes cn
      LEFT JOIN open_item_divisas oid ON oid."noteId" = cn."id"
    `),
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

  const summary = summaryRows[0];
  const totalPendingRef = Number(summary?.totalPendingRef ?? 0);
  const totalPendingDivisas = Number(BigInt(summary?.totalPendingDivisasCents ?? "0")) / 100;
  const overduePendingRef = Number(summary?.overduePendingRef ?? 0);
  const overduePendingDivisas = Number(BigInt(summary?.overduePendingDivisasCents ?? "0")) / 100;
  const pendingCount = Number(summary?.pendingCount ?? 0);
  const overdueCount = Number(summary?.overdueCount ?? 0);
  const paidCount = Number(summary?.paidCount ?? 0);

  const notes = notesRows.map((row) => {
    const pendingRef = Number(row.pendingRefBalance);
    const status = deriveDeliveryNoteStatus(row.status, pendingRef, row.issuedAt, now);
    const pendingDivisas =
      status === "VOIDED" || pendingRef <= 0
        ? 0
        : sumPendingDivisasNumber(row.items);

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
