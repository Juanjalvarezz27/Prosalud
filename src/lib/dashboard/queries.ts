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
  totalSoldDivisas: number;
  totalCollectedRef: number;
  totalCollectedDivisas: number;
  totalCollectedRefBs: number;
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
  monthKey: string; // YYYY-MM-DD
  label: string; // e.g. "09 Dic 2026"
  shortLabel: string; // e.g. "9"
  soldRef: number;
  collectedRef: number;
  divisasUsd: number;
  refBsUsd: number;
  bsAmount: number;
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
  divisasUsd: number;
  refBsUsd: number;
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

export interface ClientOpenNoteSummary {
  noteNumber: string;
  dueDate: string;
  daysRemaining: number;
  pendingRefBalance: number;
  pendingDivisas: number;
}

export interface CollectionAlertItem {
  noteId: string;
  noteNumber: string;
  clientKey: string;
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
  clientOpenNotesByClientKey: Record<string, ClientOpenNoteSummary[]>;
  totalAlertsCount: number;
}

const MAX_COLLECTION_ALERTS = 50;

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
  const yearRaw = Number(getSearchParam(searchParams, "year"));
  const monthRaw = Number(getSearchParam(searchParams, "month"));
  if (
    Number.isInteger(yearRaw) &&
    Number.isInteger(monthRaw) &&
    yearRaw >= 2020 &&
    yearRaw <= 2100 &&
    monthRaw >= 1 &&
    monthRaw <= 12
  ) {
    const { from, to } = getMonthBoundsIso(yearRaw, monthRaw);
    const prev = shiftMonth(todayCal.year, todayCal.month, -1);
    const preset: DashboardDatePreset =
      yearRaw === todayCal.year && monthRaw === todayCal.month
        ? "this_month"
        : yearRaw === prev.year && monthRaw === prev.month
          ? "last_month"
          : "custom";
    return {
      preset,
      from,
      to,
      periodLabel: formatPeriodLabel(preset, from, to),
    };
  }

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

function buildMonthDaysWindow(toIso: string): Array<{
  dayKey: string;
  label: string;
  shortLabel: string;
}> {
  const toCal = parseIsoDateString(toIso);
  const bounds = getMonthBoundsIso(toCal.year, toCal.month);
  const lastDay = parseIsoDateString(bounds.to).day;
  const monthShort = MONTH_NAMES_SHORT[toCal.month - 1];
  const ym = `${toCal.year}-${String(toCal.month).padStart(2, "0")}`;

  const days: Array<{
    dayKey: string;
    label: string;
    shortLabel: string;
  }> = [];

  for (let d = 1; d <= lastDay; d++) {
    const dayStr = String(d).padStart(2, "0");
    days.push({
      dayKey: `${ym}-${dayStr}`,
      label: `${dayStr} ${monthShort} ${toCal.year}`,
      shortLabel: String(d),
    });
  }

  return days;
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

  const dayWindow = buildMonthDaysWindow(filters.to);
  const toCal = parseIsoDateString(filters.to);
  const monthBounds = getMonthBoundsIso(toCal.year, toCal.month);
  const chartStartUtc = getCaracasDayStartUtc(monthBounds.from);
  const chartEndUtc = getCaracasDayEndUtc(monthBounds.to);

  // Lote 1 de consultas consolidadas (KPIs actuales + previos + métodos + evolución diaria)
  const [
    notesPeriodAggRows,
    paymentsPeriodAggRows,
    quotesPeriodAggRows,
    methodGroups,
    dailyCollectedRows,
  ] = await Promise.all([
    prisma.$queryRaw<
      Array<{
        soldCents: string;
        soldDivisasCents: string;
        validNotesCount: number;
        prevSoldCents: string;
        prevNotesCount: number;
      }>
    >(Prisma.sql`
      SELECT
        COALESCE(SUM(ROUND(dn."totalRef" * 100)::bigint) FILTER (WHERE dn."issuedAt" >= ${rangeStartUtc} AND dn."issuedAt" <= ${rangeEndUtc}), 0)::text AS "soldCents",
        COALESCE(SUM(ROUND(dn."totalDivisas" * 100)::bigint) FILTER (WHERE dn."issuedAt" >= ${rangeStartUtc} AND dn."issuedAt" <= ${rangeEndUtc}), 0)::text AS "soldDivisasCents",
        COUNT(*) FILTER (WHERE dn."issuedAt" >= ${rangeStartUtc} AND dn."issuedAt" <= ${rangeEndUtc})::int AS "validNotesCount",
        COALESCE(SUM(ROUND(dn."totalRef" * 100)::bigint) FILTER (WHERE dn."issuedAt" >= ${prevStartUtc} AND dn."issuedAt" <= ${prevEndUtc}), 0)::text AS "prevSoldCents",
        COUNT(*) FILTER (WHERE dn."issuedAt" >= ${prevStartUtc} AND dn."issuedAt" <= ${prevEndUtc})::int AS "prevNotesCount"
      FROM "DeliveryNote" dn
      WHERE dn."status" <> 'VOIDED'::"DeliveryNoteStatus"
        AND (
          (dn."issuedAt" >= ${rangeStartUtc} AND dn."issuedAt" <= ${rangeEndUtc})
          OR (dn."issuedAt" >= ${prevStartUtc} AND dn."issuedAt" <= ${prevEndUtc})
        )
    `),
    prisma.$queryRaw<
      Array<{
        collectedCents: string;
        divisasCents: string;
        refBsCents: string;
        prevCollectedCents: string;
        prevPaymentsCount: number;
      }>
    >(Prisma.sql`
      SELECT
        COALESCE(SUM(ROUND(p."totalRefCanceled" * 100)::bigint) FILTER (WHERE p."paidAt" >= ${rangeStartUtc} AND p."paidAt" <= ${rangeEndUtc}), 0)::text AS "collectedCents",
        COALESCE(SUM(ROUND(p."totalCashUsd" * 100)::bigint) FILTER (WHERE p."paidAt" >= ${rangeStartUtc} AND p."paidAt" <= ${rangeEndUtc}), 0)::text AS "divisasCents",
        COALESCE(SUM(
          ROUND(
            CASE
              WHEN p."bcvRateSnapshot" > 0 THEN p."totalBs" / p."bcvRateSnapshot"
              ELSE 0
            END * 100
          )::bigint
        ) FILTER (WHERE p."paidAt" >= ${rangeStartUtc} AND p."paidAt" <= ${rangeEndUtc}), 0)::text AS "refBsCents",
        COALESCE(SUM(ROUND(p."totalRefCanceled" * 100)::bigint) FILTER (WHERE p."paidAt" >= ${prevStartUtc} AND p."paidAt" <= ${prevEndUtc}), 0)::text AS "prevCollectedCents",
        COUNT(*) FILTER (WHERE p."paidAt" >= ${prevStartUtc} AND p."paidAt" <= ${prevEndUtc})::int AS "prevPaymentsCount"
      FROM "Payment" p
      INNER JOIN "DeliveryNote" dn ON dn."id" = p."deliveryNoteId"
      WHERE dn."status" <> 'VOIDED'::"DeliveryNoteStatus"
        AND (
          (p."paidAt" >= ${rangeStartUtc} AND p."paidAt" <= ${rangeEndUtc})
          OR (p."paidAt" >= ${prevStartUtc} AND p."paidAt" <= ${prevEndUtc})
        )
    `),
    prisma.$queryRaw<
      Array<{
        periodCount: number;
        prevCount: number;
      }>
    >(Prisma.sql`
      SELECT
        COUNT(*) FILTER (WHERE q."convertedAt" >= ${rangeStartUtc} AND q."convertedAt" <= ${rangeEndUtc})::int AS "periodCount",
        COUNT(*) FILTER (WHERE q."convertedAt" >= ${prevStartUtc} AND q."convertedAt" <= ${prevEndUtc})::int AS "prevCount"
      FROM "Quote" q
      WHERE (q."convertedAt" >= ${rangeStartUtc} AND q."convertedAt" <= ${rangeEndUtc})
         OR (q."convertedAt" >= ${prevStartUtc} AND q."convertedAt" <= ${prevEndUtc})
    `),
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
        dayKey: string;
        divisasCents: string;
        refCents: string;
        bsCents: string;
        paymentsCount: bigint | number;
      }>
    >(Prisma.sql`
      SELECT
        TO_CHAR(p."paidAt" AT TIME ZONE 'America/Caracas', 'YYYY-MM-DD') AS "dayKey",
        COALESCE(SUM(ROUND(p."totalCashUsd" * 100)::bigint), 0)::text AS "divisasCents",
        COALESCE(SUM(
          ROUND(
            CASE
              WHEN p."bcvRateSnapshot" > 0 THEN p."totalBs" / p."bcvRateSnapshot"
              ELSE 0
            END * 100
          )::bigint
        ), 0)::text AS "refCents",
        COALESCE(SUM(ROUND(p."totalBs" * 100)::bigint), 0)::text AS "bsCents",
        COUNT(*)::bigint AS "paymentsCount"
      FROM "Payment" p
      INNER JOIN "DeliveryNote" dn ON dn."id" = p."deliveryNoteId"
      WHERE dn."status" <> 'VOIDED'::"DeliveryNoteStatus"
        AND p."paidAt" >= ${chartStartUtc}
        AND p."paidAt" <= ${chartEndUtc}
      GROUP BY 1
    `),
  ]);

  // Lote 2 de consultas (rankings + snapshot de cartera + top alertas acotadas)
  const [
    topProductRows,
    topClientRows,
    topWorkerRows,
    receivablesAggRows,
    alertNoteRows,
  ] = await Promise.all([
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
        divisasCents: string;
        refBsCents: string;
      }>
    >(Prisma.sql`
      SELECT
        COALESCE(dn."clientId", 'name:' || LOWER(BTRIM(dn."clientNameSnapshot"))) AS "key",
        MAX(dn."clientId") AS "clientId",
        MIN(dn."clientNameSnapshot") AS "clientName",
        COUNT(DISTINCT dn."id")::bigint AS "notesCount",
        COALESCE(SUM(ROUND(p."totalRefCanceled" * 100)::bigint), 0)::text AS "totalCents",
        COALESCE(SUM(ROUND(p."totalCashUsd" * 100)::bigint), 0)::text AS "divisasCents",
        COALESCE(SUM(
          ROUND(
            CASE
              WHEN p."bcvRateSnapshot" > 0 THEN p."totalBs" / p."bcvRateSnapshot"
              ELSE 0
            END * 100
          )::bigint
        ), 0)::text AS "refBsCents"
      FROM "DeliveryNote" dn
      INNER JOIN "Payment" p ON p."deliveryNoteId" = dn."id"
      WHERE dn."status" = 'PAID'::"DeliveryNoteStatus"
        AND dn."issuedAt" >= ${rangeStartUtc}
        AND dn."issuedAt" <= ${rangeEndUtc}
      GROUP BY 1
      ORDER BY SUM(p."totalRefCanceled") DESC, "notesCount" DESC, "clientName" ASC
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
          ROUND(dn."pendingRefBalance" * 100)::bigint AS "pendingRefCents"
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
        COUNT(*)::bigint AS "openCount",
        COUNT(*) FILTER (WHERE onote."dueDate" < ${todayIso})::bigint AS "overdueCount",
        COUNT(*) FILTER (WHERE onote."dueDate" >= ${todayIso} AND onote."dueDate" <= ${dueSoonLimitIso})::bigint AS "dueSoonCount",
        COALESCE(SUM(onote."pendingRefCents"), 0)::text AS "totalReceivableRefCents",
        COALESCE(SUM(onote."pendingRefCents") FILTER (WHERE onote."dueDate" < ${todayIso}), 0)::text AS "totalOverdueRefCents",
        COALESCE(SUM(onote."pendingRefCents") FILTER (WHERE onote."dueDate" >= ${todayIso} AND onote."dueDate" <= ${dueSoonLimitIso}), 0)::text AS "totalDueSoonRefCents",
        COALESCE(SUM(COALESCE(oid."pendingDivisasCents", 0)), 0)::text AS "totalReceivableDivisasCents",
        COALESCE(SUM(COALESCE(oid."pendingDivisasCents", 0)) FILTER (WHERE onote."dueDate" < ${todayIso}), 0)::text AS "totalOverdueDivisasCents",
        COALESCE(SUM(COALESCE(oid."pendingDivisasCents", 0)) FILTER (WHERE onote."dueDate" >= ${todayIso} AND onote."dueDate" <= ${dueSoonLimitIso}), 0)::text AS "totalDueSoonDivisasCents"
      FROM open_notes onote
      LEFT JOIN open_item_divisas oid ON oid."deliveryNoteId" = onote."id"
    `),
    prisma.deliveryNote.findMany({
      where: {
        status: { not: "VOIDED" },
        pendingRefBalance: { gt: 0 },
        dueDate: { lte: dueSoonLimitIso },
      },
      orderBy: [{ dueDate: "asc" }, { issuedAt: "asc" }, { sequenceNumber: "asc" }],
      take: MAX_COLLECTION_ALERTS,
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
  const notesAgg = notesPeriodAggRows[0];
  const paymentsAgg = paymentsPeriodAggRows[0];
  const quotesAgg = quotesPeriodAggRows[0];

  const soldCents = BigInt(notesAgg?.soldCents ?? "0");
  const soldDivisasCents = BigInt(notesAgg?.soldDivisasCents ?? "0");
  const validNotesCount = Number(notesAgg?.validNotesCount ?? 0);
  const collectedDivisasCents = BigInt(paymentsAgg?.divisasCents ?? "0");
  const collectedRefBsCents = BigInt(paymentsAgg?.refBsCents ?? "0");
  const collectedCents = BigInt(paymentsAgg?.collectedCents ?? "0");
  const periodConvertedQuotesCount = Number(quotesAgg?.periodCount ?? 0);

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

  const prevSoldCents = BigInt(notesAgg?.prevSoldCents ?? "0");
  const prevNotesCount = Number(notesAgg?.prevNotesCount ?? 0);
  const prevCollectedCents = BigInt(paymentsAgg?.prevCollectedCents ?? "0");
  const prevPaymentsCount = Number(paymentsAgg?.prevPaymentsCount ?? 0);
  const prevConvertedQuotesCount = Number(quotesAgg?.prevCount ?? 0);
  const hasPreviousData =
    prevNotesCount > 0 ||
    prevPaymentsCount > 0 ||
    prevConvertedQuotesCount > 0;

  // 9.2 Daily collections evolution (Divisas vs Ref.) for the selected month
  const dayBuckets = new Map<
    string,
    {
      divisasCents: bigint;
      refCents: bigint;
      bsCents: bigint;
      paymentsCount: number;
    }
  >();
  for (const d of dayWindow) {
    dayBuckets.set(d.dayKey, {
      divisasCents: 0n,
      refCents: 0n,
      bsCents: 0n,
      paymentsCount: 0,
    });
  }

  for (const row of dailyCollectedRows) {
    const bucket = dayBuckets.get(row.dayKey);
    if (!bucket) continue;
    bucket.divisasCents = BigInt(row.divisasCents);
    bucket.refCents = BigInt(row.refCents);
    bucket.bsCents = BigInt(row.bsCents);
    bucket.paymentsCount = Number(row.paymentsCount);
  }

  const monthlySales: MonthlySalesPoint[] = dayWindow.map((d) => {
    const bucket = dayBuckets.get(d.dayKey)!;
    const totalCollectedCents = bucket.divisasCents + bucket.refCents;
    return {
      monthKey: d.dayKey,
      label: d.label,
      shortLabel: d.shortLabel,
      soldRef: 0,
      collectedRef: centsToNumber(totalCollectedCents),
      divisasUsd: centsToNumber(bucket.divisasCents),
      refBsUsd: centsToNumber(bucket.refCents),
      bsAmount: centsToNumber(bucket.bsCents),
      notesCount: bucket.paymentsCount,
    };
  });

  // 9.4 & 9.5 Receivables snapshot & collection alerts (top acotado y notas deduplicadas por cliente)
  const recRow = receivablesAggRows[0];
  const openCount = Number(recRow?.openCount ?? 0);
  const overdueCount = Number(recRow?.overdueCount ?? 0);
  const dueSoonCount = Number(recRow?.dueSoonCount ?? 0);
  const totalAlertsCount = overdueCount + dueSoonCount;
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

  const clientOpenNotesByClientKey: Record<string, ClientOpenNoteSummary[]> = {};
  for (const [key, entry] of clientOpenMap.entries()) {
    clientOpenNotesByClientKey[key] = entry.clientOpenNotes;
  }

  const alerts: CollectionAlertItem[] = alertNoteRows.map((note) => {
    const pendingRefCents = parseCents(note.pendingRefBalance.toString());
    const pendingDivisasCents = sumPendingDivisasCents(note.items);
    const isOverdue = note.dueDate < todayIso;
    const daysRemaining = diffIsoDays(todayIso, note.dueDate);
    const clientKey =
      note.clientId ?? `name:${note.clientNameSnapshot.trim().toLowerCase()}`;
    const clientOpen = clientOpenMap.get(clientKey);
    if (!clientOpenNotesByClientKey[clientKey]) {
      clientOpenNotesByClientKey[clientKey] = [
        {
          noteNumber: note.noteNumber,
          dueDate: note.dueDate,
          daysRemaining,
          pendingRefBalance: centsToNumber(pendingRefCents),
          pendingDivisas: centsToNumber(pendingDivisasCents),
        },
      ];
    }
    return {
      noteId: note.id,
      noteNumber: note.noteNumber,
      clientKey,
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
    divisasUsd: centsToNumber(BigInt(item.divisasCents)),
    refBsUsd: centsToNumber(BigInt(item.refBsCents)),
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
      totalSoldDivisas: centsToNumber(soldDivisasCents),
      totalCollectedRef: centsToNumber(collectedDivisasCents + collectedRefBsCents),
      totalCollectedDivisas: centsToNumber(collectedDivisasCents),
      totalCollectedRefBs: centsToNumber(collectedRefBsCents),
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
    clientOpenNotesByClientKey,
    totalAlertsCount,
  };
}
