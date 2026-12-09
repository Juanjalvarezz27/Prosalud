import { Prisma } from "../../generated/prisma/client.ts";
import {
  addCaracasDays,
  formatCalendarDateIso,
  formatCaracasIsoDate,
  getCaracasCalendarDate,
  getCaracasDayEndUtc,
  getCaracasDayStartUtc,
  parseIsoDateString,
} from "../dates.ts";
import { sumPendingDivisasCents } from "../delivery-notes/balances.ts";
import { centsToNumber, parseCents } from "../money.ts";
import { getSearchParam, type RawSearchParams } from "../pagination.ts";
import { prisma } from "../prisma.ts";

export type DashboardDatePreset =
  | "this_month"
  | "last_month"
  | "last_6_months"
  | "custom";

export interface DashboardFilters {
  preset: DashboardDatePreset;
  from: string; // YYYY-MM-DD (America/Caracas)
  to: string; // YYYY-MM-DD (America/Caracas)
  periodLabel: string;
}

export interface DashboardKpis {
  totalSoldRef: number;
  totalCollectedRef: number;
  validNotesCount: number;
  convertedQuotesCount: number;
  comparison: {
    label: string;
    hasPreviousData: boolean;
    previousSoldRef: number;
    previousCollectedRef: number;
    previousNotesCount: number;
    previousConvertedQuotesCount: number;
    soldDeltaPct: number | null;
    collectedDeltaPct: number | null;
  };
}

export interface MonthlySalesPoint {
  monthKey: string; // YYYY-MM
  label: string; // e.g. "Dic 2026"
  shortLabel: string; // e.g. "Dic"
  soldRef: number;
  collectedRef: number;
  notesCount: number;
}

export interface ProductRankingItem {
  key: string;
  productId: string | null;
  description: string;
  unitsSold: number;
  totalRef: number;
}

export interface ClientRankingItem {
  key: string;
  clientId: string | null;
  clientName: string;
  notesCount: number;
  totalRef: number;
}

export interface WorkerRankingItem {
  key: string;
  workerId: string | null;
  workerName: string;
  notesCount: number;
  totalRef: number;
}

export interface PaymentMethodBreakdown {
  cashUsd: number;
  transferBs: number;
  mobilePaymentBs: number;
  cashUsdPaymentsCount: number;
  transferBsPaymentsCount: number;
  mobilePaymentBsPaymentsCount: number;
}

export interface DashboardReceivablesSnapshot {
  totalReceivableRef: number;
  totalReceivableDivisas: number;
  totalOverdueRef: number;
  totalOverdueDivisas: number;
  totalDueSoonRef: number;
  totalDueSoonDivisas: number;
  openCount: number;
  overdueCount: number;
  dueSoonCount: number;
}

export interface CollectionAlertItem {
  noteId: string;
  noteNumber: string;
  clientId: string | null;
  clientName: string;
  clientPhone: string | null;
  dueDate: string;
  daysRemaining: number;
  isOverdue: boolean;
  pendingRefBalance: number;
  pendingDivisas: number;
  openNotesForClient: number;
  clientPendingRef: number;
  clientPendingDivisas: number;
  clientOpenNotes: Array<{
    noteNumber: string;
    dueDate: string;
    daysRemaining: number;
    pendingRefBalance: number;
    pendingDivisas: number;
  }>;
}

export interface DashboardStats {
  filters: DashboardFilters;
  todayIso: string;
  kpis: DashboardKpis;
  monthlySales: MonthlySalesPoint[];
  rankings: {
    topProducts: ProductRankingItem[];
    topClients: ClientRankingItem[];
    salesByWorker: WorkerRankingItem[];
  };
  paymentMethods: PaymentMethodBreakdown;
  receivables: DashboardReceivablesSnapshot;
  alerts: CollectionAlertItem[];
  totalAlertsCount: number;
}

const MONTH_NAMES_FULL = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

const MONTH_NAMES_SHORT = [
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

const DUE_SOON_DAYS = 3;
const MAX_ALERTS_IN_DASHBOARD = 8;
const MAX_RANKING_ITEMS = 5;

function getMonthBoundsIso(year: number, month: number): {
  from: string;
  to: string;
} {
  const from = formatCalendarDateIso({ year, month, day: 1 });
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const to = formatCalendarDateIso({ year, month, day: lastDay });
  return { from, to };
}

function shiftMonth(year: number, month: number, deltaMonths: number): {
  year: number;
  month: number;
} {
  const d = new Date(Date.UTC(year, month - 1 + deltaMonths, 1));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
  };
}

function tryParseIsoDate(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const parsed = parseIsoDateString(value);
    return formatCalendarDateIso(parsed);
  } catch {
    return null;
  }
}

function formatShortVeDate(iso: string): string {
  const { year, month, day } = parseIsoDateString(iso);
  return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
}

function formatPeriodLabel(
  preset: DashboardDatePreset,
  from: string,
  to: string
): string {
  const fromCal = parseIsoDateString(from);
  const toCal = parseIsoDateString(to);

  if (
    fromCal.year === toCal.year &&
    fromCal.month === toCal.month &&
    from === formatCalendarDateIso({ year: fromCal.year, month: fromCal.month, day: 1 })
  ) {
    const lastDay = new Date(Date.UTC(toCal.year, toCal.month, 0)).getUTCDate();
    if (toCal.day === lastDay) {
      return `${MONTH_NAMES_FULL[fromCal.month - 1]} ${fromCal.year}`;
    }
  }

  if (preset === "last_6_months") {
    return "Últimos 6 meses";
  }

  return `${formatShortVeDate(from)} – ${formatShortVeDate(to)}`;
}

export function parseDashboardFilters(
  searchParams?: RawSearchParams,
  now: Date = new Date()
): DashboardFilters {
  const todayCal = getCaracasCalendarDate(now);
  const presetRaw = getSearchParam(searchParams, "preset");
  const fromParam = tryParseIsoDate(getSearchParam(searchParams, "from"));
  const toParam = tryParseIsoDate(getSearchParam(searchParams, "to"));

  if (fromParam && toParam) {
    const [from, to] = fromParam <= toParam ? [fromParam, toParam] : [toParam, fromParam];
    const preset: DashboardDatePreset =
      presetRaw === "this_month" ||
      presetRaw === "last_month" ||
      presetRaw === "last_6_months"
        ? presetRaw
        : "custom";
    return {
      preset,
      from,
      to,
      periodLabel: formatPeriodLabel(preset, from, to),
    };
  }

  if (presetRaw === "last_month") {
    const prev = shiftMonth(todayCal.year, todayCal.month, -1);
    const { from, to } = getMonthBoundsIso(prev.year, prev.month);
    return {
      preset: "last_month",
      from,
      to,
      periodLabel: formatPeriodLabel("last_month", from, to),
    };
  }

  if (presetRaw === "last_6_months") {
    const start = shiftMonth(todayCal.year, todayCal.month, -5);
    const { from } = getMonthBoundsIso(start.year, start.month);
    const { to } = getMonthBoundsIso(todayCal.year, todayCal.month);
    return {
      preset: "last_6_months",
      from,
      to,
      periodLabel: formatPeriodLabel("last_6_months", from, to),
    };
  }

  const { from, to } = getMonthBoundsIso(todayCal.year, todayCal.month);
  return {
    preset: "this_month",
    from,
    to,
    periodLabel: formatPeriodLabel("this_month", from, to),
  };
}

function getPreviousComparisonRange(filters: DashboardFilters): {
  from: string;
  to: string;
  label: string;
} {
  const fromCal = parseIsoDateString(filters.from);
  const toCal = parseIsoDateString(filters.to);
  const lastDay = new Date(Date.UTC(toCal.year, toCal.month, 0)).getUTCDate();

  const isSingleFullMonth =
    fromCal.year === toCal.year &&
    fromCal.month === toCal.month &&
    fromCal.day === 1 &&
    toCal.day === lastDay;

  if (isSingleFullMonth) {
    const prev = shiftMonth(fromCal.year, fromCal.month, -1);
    const bounds = getMonthBoundsIso(prev.year, prev.month);
    return {
      ...bounds,
      label: `vs. ${MONTH_NAMES_SHORT[prev.month - 1]} ${prev.year}`,
    };
  }

  const startUtc = getCaracasDayStartUtc(fromCal);
  const endUtc = getCaracasDayStartUtc(toCal);
  const spanDays = Math.max(
    1,
    Math.round((endUtc.getTime() - startUtc.getTime()) / 86_400_000) + 1
  );
  const prevTo = formatCalendarDateIso(addCaracasDays(fromCal, -1));
  const prevFrom = formatCalendarDateIso(addCaracasDays(fromCal, -spanDays));
  return {
    from: prevFrom,
    to: prevTo,
    label: "vs. período anterior",
  };
}

function computeDeltaPercent(currentCents: bigint, previousCents: bigint): number | null {
  if (previousCents <= 0n) return null;
  const pct =
    (Number(currentCents - previousCents) / Number(previousCents)) * 100;
  return Math.round(pct * 10) / 10;
}

function diffIsoDays(fromIso: string, toIso: string): number {
  const fromMs = getCaracasDayStartUtc(fromIso).getTime();
  const toMs = getCaracasDayStartUtc(toIso).getTime();
  return Math.round((toMs - fromMs) / 86_400_000);
}

function buildMonthWindow(fromIso: string, toIso: string): Array<{
  year: number;
  month: number;
  monthKey: string;
  label: string;
  shortLabel: string;
}> {
  const fromCal = parseIsoDateString(fromIso);
  const toCal = parseIsoDateString(toIso);

  const monthsDiff =
    (toCal.year - fromCal.year) * 12 + (toCal.month - fromCal.month);
  const windowSize = Math.min(12, Math.max(6, monthsDiff + 1));

  const months: Array<{
    year: number;
    month: number;
    monthKey: string;
    label: string;
    shortLabel: string;
  }> = [];

  for (let i = windowSize - 1; i >= 0; i--) {
    const m = shiftMonth(toCal.year, toCal.month, -i);
    const monthKey = `${m.year}-${String(m.month).padStart(2, "0")}`;
    months.push({
      year: m.year,
      month: m.month,
      monthKey,
      label: `${MONTH_NAMES_SHORT[m.month - 1]} ${m.year}`,
      shortLabel: MONTH_NAMES_SHORT[m.month - 1],
    });
  }

  return months;
}

export async function getDashboardStats(
  searchParams?: RawSearchParams,
  now: Date = new Date()
): Promise<DashboardStats> {
  const filters = parseDashboardFilters(searchParams, now);
  const todayIso = formatCaracasIsoDate(now);
  const dueSoonLimitIso = formatCalendarDateIso(
    addCaracasDays(todayIso, DUE_SOON_DAYS)
  );

  const rangeStartUtc = getCaracasDayStartUtc(filters.from);
  const rangeEndUtc = getCaracasDayEndUtc(filters.to);

  const prevRange = getPreviousComparisonRange(filters);
  const prevStartUtc = getCaracasDayStartUtc(prevRange.from);
  const prevEndUtc = getCaracasDayEndUtc(prevRange.to);

  const monthWindow = buildMonthWindow(filters.from, filters.to);
  const chartStartIso = getMonthBoundsIso(
    monthWindow[0].year,
    monthWindow[0].month
  ).from;
  const chartEndIso = getMonthBoundsIso(
    monthWindow[monthWindow.length - 1].year,
    monthWindow[monthWindow.length - 1].month
  ).to;
  const chartStartUtc = getCaracasDayStartUtc(chartStartIso);
  const chartEndUtc = getCaracasDayEndUtc(chartEndIso);

  const [
    periodNotesAgg,
    periodPaymentsAgg,
    periodConvertedQuotesCount,
    prevNotesAgg,
    prevPaymentsAgg,
    prevConvertedQuotesCount,
    methodGroups,
    topProductRows,
    topClientRows,
    topWorkerRows,
    monthlySoldRows,
    monthlyCollectedRows,
    receivablesAggRows,
    totalAlertsCount,
    alertNoteRows,
  ] = await Promise.all([
    prisma.deliveryNote.aggregate({
      where: {
        status: { not: "VOIDED" },
        issuedAt: { gte: rangeStartUtc, lte: rangeEndUtc },
      },
      _sum: { totalRef: true },
      _count: { _all: true },
    }),
    prisma.payment.aggregate({
      where: {
        paidAt: { gte: rangeStartUtc, lte: rangeEndUtc },
        deliveryNote: { status: { not: "VOIDED" } },
      },
      _sum: { totalRefCanceled: true },
      _count: { _all: true },
    }),
    prisma.quote.count({
      where: {
        convertedAt: { gte: rangeStartUtc, lte: rangeEndUtc },
      },
    }),
    prisma.deliveryNote.aggregate({
      where: {
        status: { not: "VOIDED" },
        issuedAt: { gte: prevStartUtc, lte: prevEndUtc },
      },
      _sum: { totalRef: true },
      _count: { _all: true },
    }),
    prisma.payment.aggregate({
      where: {
        paidAt: { gte: prevStartUtc, lte: prevEndUtc },
        deliveryNote: { status: { not: "VOIDED" } },
      },
      _sum: { totalRefCanceled: true },
      _count: { _all: true },
    }),
    prisma.quote.count({
      where: {
        convertedAt: { gte: prevStartUtc, lte: prevEndUtc },
      },
    }),
    prisma.paymentMethodEntry.groupBy({
      by: ["method"],
      where: {
        payment: {
          paidAt: { gte: rangeStartUtc, lte: rangeEndUtc },
          deliveryNote: { status: { not: "VOIDED" } },
        },
      },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.$queryRaw<
      Array<{
        key: string;
        productId: string | null;
        description: string;
        unitsSold: bigint | number;
        totalCents: string;
      }>
    >(Prisma.sql`
      SELECT
        COALESCE(i."productId", 'desc:' || LOWER(BTRIM(i."descriptionSnapshot"))) AS "key",
        MAX(i."productId") AS "productId",
        MIN(i."descriptionSnapshot") AS "description",
        SUM(i."quantity")::bigint AS "unitsSold",
        COALESCE(SUM(ROUND(i."totalRef" * 100)::bigint), 0)::text AS "totalCents"
      FROM "DeliveryNoteItem" i
      INNER JOIN "DeliveryNote" dn ON dn."id" = i."deliveryNoteId"
      WHERE dn."status" <> 'VOIDED'::"DeliveryNoteStatus"
        AND dn."issuedAt" >= ${rangeStartUtc}
        AND dn."issuedAt" <= ${rangeEndUtc}
      GROUP BY 1
      ORDER BY "unitsSold" DESC, SUM(i."totalRef") DESC, "description" ASC
      LIMIT ${MAX_RANKING_ITEMS}
    `),
    prisma.$queryRaw<
      Array<{
        key: string;
        clientId: string | null;
        clientName: string;
        notesCount: bigint | number;
        totalCents: string;
      }>
    >(Prisma.sql`
      SELECT
        COALESCE(dn."clientId", 'name:' || LOWER(BTRIM(dn."clientNameSnapshot"))) AS "key",
        MAX(dn."clientId") AS "clientId",
        MIN(dn."clientNameSnapshot") AS "clientName",
        COUNT(*)::bigint AS "notesCount",
        COALESCE(SUM(ROUND(dn."totalRef" * 100)::bigint), 0)::text AS "totalCents"
      FROM "DeliveryNote" dn
      WHERE dn."status" <> 'VOIDED'::"DeliveryNoteStatus"
        AND dn."issuedAt" >= ${rangeStartUtc}
        AND dn."issuedAt" <= ${rangeEndUtc}
      GROUP BY 1
      ORDER BY SUM(dn."totalRef") DESC, "notesCount" DESC, "clientName" ASC
      LIMIT ${MAX_RANKING_ITEMS}
    `),
    prisma.$queryRaw<
      Array<{
        key: string;
        workerId: string | null;
        workerName: string;
        notesCount: bigint | number;
        totalCents: string;
      }>
    >(Prisma.sql`
      SELECT
        COALESCE(dn."createdById", 'name:' || LOWER(BTRIM(dn."creatorNameSnapshot"))) AS "key",
        MAX(dn."createdById") AS "workerId",
        MIN(dn."creatorNameSnapshot") AS "workerName",
        COUNT(*)::bigint AS "notesCount",
        COALESCE(SUM(ROUND(dn."totalRef" * 100)::bigint), 0)::text AS "totalCents"
      FROM "DeliveryNote" dn
      WHERE dn."status" <> 'VOIDED'::"DeliveryNoteStatus"
        AND dn."issuedAt" >= ${rangeStartUtc}
        AND dn."issuedAt" <= ${rangeEndUtc}
      GROUP BY 1
      ORDER BY SUM(dn."totalRef") DESC, "notesCount" DESC, "workerName" ASC
      LIMIT ${MAX_RANKING_ITEMS}
    `),
    prisma.$queryRaw<
      Array<{
        monthKey: string;
        soldCents: string;
        notesCount: bigint | number;
      }>
    >(Prisma.sql`
      SELECT
        TO_CHAR(dn."issuedAt" AT TIME ZONE 'America/Caracas', 'YYYY-MM') AS "monthKey",
        COALESCE(SUM(ROUND(dn."totalRef" * 100)::bigint), 0)::text AS "soldCents",
        COUNT(*)::bigint AS "notesCount"
      FROM "DeliveryNote" dn
      WHERE dn."status" <> 'VOIDED'::"DeliveryNoteStatus"
        AND dn."issuedAt" >= ${chartStartUtc}
        AND dn."issuedAt" <= ${chartEndUtc}
      GROUP BY 1
    `),
    prisma.$queryRaw<
      Array<{
        monthKey: string;
        collectedCents: string;
      }>
    >(Prisma.sql`
      SELECT
        TO_CHAR(p."paidAt" AT TIME ZONE 'America/Caracas', 'YYYY-MM') AS "monthKey",
        COALESCE(SUM(ROUND(p."totalRefCanceled" * 100)::bigint), 0)::text AS "collectedCents"
      FROM "Payment" p
      INNER JOIN "DeliveryNote" dn ON dn."id" = p."deliveryNoteId"
      WHERE dn."status" <> 'VOIDED'::"DeliveryNoteStatus"
        AND p."paidAt" >= ${chartStartUtc}
        AND p."paidAt" <= ${chartEndUtc}
      GROUP BY 1
    `),
    prisma.$queryRaw<
      Array<{
        openCount: bigint | number;
        overdueCount: bigint | number;
        dueSoonCount: bigint | number;
        totalReceivableRefCents: string;
        totalOverdueRefCents: string;
        totalDueSoonRefCents: string;
        totalReceivableDivisasCents: string;
        totalOverdueDivisasCents: string;
        totalDueSoonDivisasCents: string;
      }>
    >(Prisma.sql`
      WITH open_notes AS (
        SELECT
          dn."id",
          dn."dueDate",
          ROUND(dn."pendingRefBalance" * 100)::bigint AS "pendingRefCents",
          (
            SELECT COALESCE(SUM(
              CASE
                WHEN i."pendingRefBalance" <= 0 OR i."totalRef" <= 0 THEN 0::numeric
                ELSE FLOOR(
                  (
                    ((i."pendingRefBalance" * 100)::numeric(30, 0) * (i."totalDivisas" * 100)::numeric(30, 0) * 2)
                    + (i."totalRef" * 100)::numeric(30, 0)
                  ) / ((i."totalRef" * 100)::numeric(30, 0) * 2)
                )
              END
            ), 0)::bigint
            FROM "DeliveryNoteItem" i
            WHERE i."deliveryNoteId" = dn."id"
              AND i."pendingRefBalance" > 0
          ) AS "pendingDivisasCents"
        FROM "DeliveryNote" dn
        WHERE dn."status" <> 'VOIDED'::"DeliveryNoteStatus"
          AND dn."pendingRefBalance" > 0
      )
      SELECT
        COUNT(*)::bigint AS "openCount",
        COUNT(*) FILTER (WHERE "dueDate" < ${todayIso})::bigint AS "overdueCount",
        COUNT(*) FILTER (WHERE "dueDate" >= ${todayIso} AND "dueDate" <= ${dueSoonLimitIso})::bigint AS "dueSoonCount",
        COALESCE(SUM("pendingRefCents"), 0)::text AS "totalReceivableRefCents",
        COALESCE(SUM("pendingRefCents") FILTER (WHERE "dueDate" < ${todayIso}), 0)::text AS "totalOverdueRefCents",
        COALESCE(SUM("pendingRefCents") FILTER (WHERE "dueDate" >= ${todayIso} AND "dueDate" <= ${dueSoonLimitIso}), 0)::text AS "totalDueSoonRefCents",
        COALESCE(SUM("pendingDivisasCents"), 0)::text AS "totalReceivableDivisasCents",
        COALESCE(SUM("pendingDivisasCents") FILTER (WHERE "dueDate" < ${todayIso}), 0)::text AS "totalOverdueDivisasCents",
        COALESCE(SUM("pendingDivisasCents") FILTER (WHERE "dueDate" >= ${todayIso} AND "dueDate" <= ${dueSoonLimitIso}), 0)::text AS "totalDueSoonDivisasCents"
      FROM open_notes
    `),
    prisma.deliveryNote.count({
      where: {
        status: { not: "VOIDED" },
        pendingRefBalance: { gt: 0 },
        dueDate: { lte: dueSoonLimitIso },
      },
    }),
    prisma.deliveryNote.findMany({
      where: {
        status: { not: "VOIDED" },
        pendingRefBalance: { gt: 0 },
        dueDate: { lte: dueSoonLimitIso },
      },
      orderBy: [{ dueDate: "asc" }, { issuedAt: "asc" }, { sequenceNumber: "asc" }],
      take: MAX_ALERTS_IN_DASHBOARD,
      select: {
        id: true,
        noteNumber: true,
        clientId: true,
        clientNameSnapshot: true,
        clientPhoneSnapshot: true,
        dueDate: true,
        pendingRefBalance: true,
        client: { select: { phone: true } },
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
  ]);

  // 9.1 KPIs & Rankings (9.3)
  const soldCents = parseCents(periodNotesAgg._sum.totalRef?.toString() ?? "0");
  const validNotesCount = periodNotesAgg._count._all;
  const collectedCents = parseCents(
    periodPaymentsAgg._sum.totalRefCanceled?.toString() ?? "0"
  );
  const validPaymentsCount = periodPaymentsAgg._count._all;

  let cashUsdCents = 0n;
  let transferBsCents = 0n;
  let mobilePaymentBsCents = 0n;
  let cashUsdPaymentsCount = 0;
  let transferBsPaymentsCount = 0;
  let mobilePaymentBsPaymentsCount = 0;

  for (const group of methodGroups) {
    const amountCents = parseCents(group._sum.amount?.toString() ?? "0");
    if (group.method === "CASH_USD") {
      cashUsdCents = amountCents;
      cashUsdPaymentsCount = group._count._all;
    } else if (group.method === "TRANSFER_BS") {
      transferBsCents = amountCents;
      transferBsPaymentsCount = group._count._all;
    } else if (group.method === "MOBILE_PAYMENT_BS") {
      mobilePaymentBsCents = amountCents;
      mobilePaymentBsPaymentsCount = group._count._all;
    }
  }

  const prevSoldCents = parseCents(prevNotesAgg._sum.totalRef?.toString() ?? "0");
  const prevNotesCount = prevNotesAgg._count._all;
  const prevCollectedCents = parseCents(
    prevPaymentsAgg._sum.totalRefCanceled?.toString() ?? "0"
  );
  const prevPaymentsCount = prevPaymentsAgg._count._all;
  const hasPreviousData =
    prevNotesCount > 0 ||
    prevPaymentsCount > 0 ||
    prevConvertedQuotesCount > 0;

  // 9.2 Monthly evolution
  const monthBuckets = new Map<
    string,
    { soldCents: bigint; collectedCents: bigint; notesCount: number }
  >();
  for (const m of monthWindow) {
    monthBuckets.set(m.monthKey, {
      soldCents: 0n,
      collectedCents: 0n,
      notesCount: 0,
    });
  }

  for (const row of monthlySoldRows) {
    const bucket = monthBuckets.get(row.monthKey);
    if (bucket) {
      bucket.soldCents = BigInt(row.soldCents);
      bucket.notesCount = Number(row.notesCount);
    }
  }

  for (const row of monthlyCollectedRows) {
    const bucket = monthBuckets.get(row.monthKey);
    if (bucket) {
      bucket.collectedCents = BigInt(row.collectedCents);
    }
  }

  const monthlySales: MonthlySalesPoint[] = monthWindow.map((m) => {
    const bucket = monthBuckets.get(m.monthKey)!;
    return {
      monthKey: m.monthKey,
      label: m.label,
      shortLabel: m.shortLabel,
      soldRef: centsToNumber(bucket.soldCents),
      collectedRef: centsToNumber(bucket.collectedCents),
      notesCount: bucket.notesCount,
    };
  });

  // 9.4 & 9.5 Receivables snapshot & collection alerts (solo notas abiertas de los <= 8 clientes con alerta)
  const recRow = receivablesAggRows[0];
  const openCount = Number(recRow?.openCount ?? 0);
  const overdueCount = Number(recRow?.overdueCount ?? 0);
  const dueSoonCount = Number(recRow?.dueSoonCount ?? 0);
  const totalReceivableRefCents = BigInt(recRow?.totalReceivableRefCents ?? "0");
  const totalOverdueRefCents = BigInt(recRow?.totalOverdueRefCents ?? "0");
  const totalDueSoonRefCents = BigInt(recRow?.totalDueSoonRefCents ?? "0");
  const totalReceivableDivisasCents = BigInt(recRow?.totalReceivableDivisasCents ?? "0");
  const totalOverdueDivisasCents = BigInt(recRow?.totalOverdueDivisasCents ?? "0");
  const totalDueSoonDivisasCents = BigInt(recRow?.totalDueSoonDivisasCents ?? "0");

  const clientOpenMap = new Map<
    string,
    {
      openNotesForClient: number;
      clientPendingRefCents: bigint;
      clientPendingDivisasCents: bigint;
      clientOpenNotes: Array<{
        noteNumber: string;
        dueDate: string;
        daysRemaining: number;
        pendingRefBalance: number;
        pendingDivisas: number;
      }>;
    }
  >();

  if (alertNoteRows.length > 0) {
    const alertClientIds = Array.from(
      new Set(
        alertNoteRows
          .map((n) => n.clientId)
          .filter((id): id is string => Boolean(id))
      )
    );
    const alertClientNames = Array.from(
      new Set(
        alertNoteRows
          .filter((n) => !n.clientId)
          .map((n) => n.clientNameSnapshot)
      )
    );
    const clientOr: Prisma.DeliveryNoteWhereInput[] = [];
    if (alertClientIds.length > 0) {
      clientOr.push({ clientId: { in: alertClientIds } });
    }
    if (alertClientNames.length > 0) {
      clientOr.push({
        clientId: null,
        clientNameSnapshot: { in: alertClientNames },
      });
    }

    const relatedClientNotes =
      clientOr.length > 0
        ? await prisma.deliveryNote.findMany({
            where: {
              status: { not: "VOIDED" },
              pendingRefBalance: { gt: 0 },
              OR: clientOr,
            },
            orderBy: [{ dueDate: "asc" }, { issuedAt: "asc" }, { sequenceNumber: "asc" }],
            select: {
              noteNumber: true,
              clientId: true,
              clientNameSnapshot: true,
              dueDate: true,
              pendingRefBalance: true,
              items: {
                where: { pendingRefBalance: { gt: 0 } },
                select: {
                  totalRef: true,
                  totalDivisas: true,
                  pendingRefBalance: true,
                },
              },
            },
          })
        : [];

    for (const note of relatedClientNotes) {
      const pendingRefCents = parseCents(note.pendingRefBalance.toString());
      const pendingDivisasCents = sumPendingDivisasCents(note.items);
      const daysRemaining = diffIsoDays(todayIso, note.dueDate);
      const clientKey =
        note.clientId ?? `name:${note.clientNameSnapshot.trim().toLowerCase()}`;
      const existingClientOpen = clientOpenMap.get(clientKey);
      const noteSummary = {
        noteNumber: note.noteNumber,
        dueDate: note.dueDate,
        daysRemaining,
        pendingRefBalance: centsToNumber(pendingRefCents),
        pendingDivisas: centsToNumber(pendingDivisasCents),
      };
      if (existingClientOpen) {
        existingClientOpen.openNotesForClient += 1;
        existingClientOpen.clientPendingRefCents += pendingRefCents;
        existingClientOpen.clientPendingDivisasCents += pendingDivisasCents;
        existingClientOpen.clientOpenNotes.push(noteSummary);
      } else {
        clientOpenMap.set(clientKey, {
          openNotesForClient: 1,
          clientPendingRefCents: pendingRefCents,
          clientPendingDivisasCents: pendingDivisasCents,
          clientOpenNotes: [noteSummary],
        });
      }
    }
  }

  const alerts: CollectionAlertItem[] = alertNoteRows.map((note) => {
    const pendingRefCents = parseCents(note.pendingRefBalance.toString());
    const pendingDivisasCents = sumPendingDivisasCents(note.items);
    const isOverdue = note.dueDate < todayIso;
    const daysRemaining = diffIsoDays(todayIso, note.dueDate);
    const clientKey =
      note.clientId ?? `name:${note.clientNameSnapshot.trim().toLowerCase()}`;
    const clientOpen = clientOpenMap.get(clientKey);
    return {
      noteId: note.id,
      noteNumber: note.noteNumber,
      clientId: note.clientId,
      clientName: note.clientNameSnapshot,
      clientPhone: note.client?.phone ?? note.clientPhoneSnapshot,
      dueDate: note.dueDate,
      daysRemaining,
      isOverdue,
      pendingRefBalance: centsToNumber(pendingRefCents),
      pendingDivisas: centsToNumber(pendingDivisasCents),
      openNotesForClient: clientOpen?.openNotesForClient ?? 1,
      clientPendingRef: centsToNumber(
        clientOpen?.clientPendingRefCents ?? pendingRefCents
      ),
      clientPendingDivisas: centsToNumber(
        clientOpen?.clientPendingDivisasCents ?? pendingDivisasCents
      ),
      clientOpenNotes: clientOpen?.clientOpenNotes ?? [
        {
          noteNumber: note.noteNumber,
          dueDate: note.dueDate,
          daysRemaining,
          pendingRefBalance: centsToNumber(pendingRefCents),
          pendingDivisas: centsToNumber(pendingDivisasCents),
        },
      ],
    };
  });

  const topProducts: ProductRankingItem[] = topProductRows.map((item) => ({
    key: item.key,
    productId: item.productId,
    description: item.description,
    unitsSold: Number(item.unitsSold),
    totalRef: centsToNumber(BigInt(item.totalCents)),
  }));

  const topClients: ClientRankingItem[] = topClientRows.map((item) => ({
    key: item.key,
    clientId: item.clientId,
    clientName: item.clientName,
    notesCount: Number(item.notesCount),
    totalRef: centsToNumber(BigInt(item.totalCents)),
  }));

  const salesByWorker: WorkerRankingItem[] = topWorkerRows.map((item) => ({
    key: item.key,
    workerId: item.workerId,
    workerName: item.workerName,
    notesCount: Number(item.notesCount),
    totalRef: centsToNumber(BigInt(item.totalCents)),
  }));

  return {
    filters,
    todayIso,
    kpis: {
      totalSoldRef: centsToNumber(soldCents),
      totalCollectedRef: centsToNumber(collectedCents),
      validNotesCount,
      convertedQuotesCount: periodConvertedQuotesCount,
      comparison: {
        label: prevRange.label,
        hasPreviousData,
        previousSoldRef: centsToNumber(prevSoldCents),
        previousCollectedRef: centsToNumber(prevCollectedCents),
        previousNotesCount: prevNotesCount,
        previousConvertedQuotesCount: prevConvertedQuotesCount,
        soldDeltaPct: hasPreviousData
          ? computeDeltaPercent(soldCents, prevSoldCents)
          : null,
        collectedDeltaPct: hasPreviousData
          ? computeDeltaPercent(collectedCents, prevCollectedCents)
          : null,
      },
    },
    monthlySales,
    rankings: {
      topProducts,
      topClients,
      salesByWorker,
    },
    paymentMethods: {
      cashUsd: centsToNumber(cashUsdCents),
      transferBs: centsToNumber(transferBsCents),
      mobilePaymentBs: centsToNumber(mobilePaymentBsCents),
      cashUsdPaymentsCount,
      transferBsPaymentsCount,
      mobilePaymentBsPaymentsCount,
    },
    receivables: {
      totalReceivableRef: centsToNumber(totalReceivableRefCents),
      totalReceivableDivisas: centsToNumber(totalReceivableDivisasCents),
      totalOverdueRef: centsToNumber(totalOverdueRefCents),
      totalOverdueDivisas: centsToNumber(totalOverdueDivisasCents),
      totalDueSoonRef: centsToNumber(totalDueSoonRefCents),
      totalDueSoonDivisas: centsToNumber(totalDueSoonDivisasCents),
      openCount,
      overdueCount,
      dueSoonCount,
    },
    alerts,
    totalAlertsCount,
  };
}
