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
    periodNotes,
    periodPayments,
    periodConvertedQuotesCount,
    prevNotes,
    prevPayments,
    prevConvertedQuotesCount,
    chartNotes,
    chartPayments,
    openNotes,
  ] = await Promise.all([
    prisma.deliveryNote.findMany({
      where: {
        status: { not: "VOIDED" },
        issuedAt: { gte: rangeStartUtc, lte: rangeEndUtc },
      },
      select: {
        id: true,
        totalRef: true,
        clientId: true,
        clientNameSnapshot: true,
        createdById: true,
        creatorNameSnapshot: true,
        items: {
          select: {
            productId: true,
            descriptionSnapshot: true,
            quantity: true,
            totalRef: true,
          },
        },
      },
    }),
    prisma.payment.findMany({
      where: {
        paidAt: { gte: rangeStartUtc, lte: rangeEndUtc },
        deliveryNote: { status: { not: "VOIDED" } },
      },
      select: {
        totalRefCanceled: true,
        methods: {
          select: {
            method: true,
            amount: true,
          },
        },
      },
    }),
    prisma.quote.count({
      where: {
        convertedAt: { gte: rangeStartUtc, lte: rangeEndUtc },
      },
    }),
    prisma.deliveryNote.findMany({
      where: {
        status: { not: "VOIDED" },
        issuedAt: { gte: prevStartUtc, lte: prevEndUtc },
      },
      select: { totalRef: true },
    }),
    prisma.payment.findMany({
      where: {
        paidAt: { gte: prevStartUtc, lte: prevEndUtc },
        deliveryNote: { status: { not: "VOIDED" } },
      },
      select: { totalRefCanceled: true },
    }),
    prisma.quote.count({
      where: {
        convertedAt: { gte: prevStartUtc, lte: prevEndUtc },
      },
    }),
    prisma.deliveryNote.findMany({
      where: {
        status: { not: "VOIDED" },
        issuedAt: { gte: chartStartUtc, lte: chartEndUtc },
      },
      select: {
        issuedAt: true,
        totalRef: true,
      },
    }),
    prisma.payment.findMany({
      where: {
        paidAt: { gte: chartStartUtc, lte: chartEndUtc },
        deliveryNote: { status: { not: "VOIDED" } },
      },
      select: {
        paidAt: true,
        totalRefCanceled: true,
      },
    }),
    prisma.deliveryNote.findMany({
      where: {
        status: { not: "VOIDED" },
        pendingRefBalance: { gt: 0 },
      },
      orderBy: [{ dueDate: "asc" }, { issuedAt: "asc" }, { sequenceNumber: "asc" }],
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
  let soldCents = 0n;
  const productMap = new Map<
    string,
    {
      key: string;
      productId: string | null;
      description: string;
      unitsSold: number;
      totalCents: bigint;
    }
  >();
  const clientMap = new Map<
    string,
    {
      key: string;
      clientId: string | null;
      clientName: string;
      notesCount: number;
      totalCents: bigint;
    }
  >();
  const workerMap = new Map<
    string,
    {
      key: string;
      workerId: string | null;
      workerName: string;
      notesCount: number;
      totalCents: bigint;
    }
  >();

  for (const note of periodNotes) {
    const noteRefCents = parseCents(note.totalRef.toString());
    soldCents += noteRefCents;

    const clientKey = note.clientId ?? `name:${note.clientNameSnapshot.trim().toLowerCase()}`;
    const existingClient = clientMap.get(clientKey);
    if (existingClient) {
      existingClient.notesCount += 1;
      existingClient.totalCents += noteRefCents;
    } else {
      clientMap.set(clientKey, {
        key: clientKey,
        clientId: note.clientId,
        clientName: note.clientNameSnapshot,
        notesCount: 1,
        totalCents: noteRefCents,
      });
    }

    const workerKey =
      note.createdById ?? `name:${note.creatorNameSnapshot.trim().toLowerCase()}`;
    const existingWorker = workerMap.get(workerKey);
    if (existingWorker) {
      existingWorker.notesCount += 1;
      existingWorker.totalCents += noteRefCents;
    } else {
      workerMap.set(workerKey, {
        key: workerKey,
        workerId: note.createdById,
        workerName: note.creatorNameSnapshot,
        notesCount: 1,
        totalCents: noteRefCents,
      });
    }

    for (const item of note.items) {
      const itemRefCents = parseCents(item.totalRef.toString());
      const productKey =
        item.productId ?? `desc:${item.descriptionSnapshot.trim().toLowerCase()}`;
      const existingProduct = productMap.get(productKey);
      if (existingProduct) {
        existingProduct.unitsSold += item.quantity;
        existingProduct.totalCents += itemRefCents;
      } else {
        productMap.set(productKey, {
          key: productKey,
          productId: item.productId,
          description: item.descriptionSnapshot,
          unitsSold: item.quantity,
          totalCents: itemRefCents,
        });
      }
    }
  }

  let collectedCents = 0n;
  let cashUsdCents = 0n;
  let transferBsCents = 0n;
  let mobilePaymentBsCents = 0n;
  let cashUsdPaymentsCount = 0;
  let transferBsPaymentsCount = 0;
  let mobilePaymentBsPaymentsCount = 0;

  for (const payment of periodPayments) {
    collectedCents += parseCents(payment.totalRefCanceled.toString());
    for (const entry of payment.methods) {
      const amountCents = parseCents(entry.amount.toString());
      if (entry.method === "CASH_USD") {
        cashUsdCents += amountCents;
        cashUsdPaymentsCount += 1;
      } else if (entry.method === "TRANSFER_BS") {
        transferBsCents += amountCents;
        transferBsPaymentsCount += 1;
      } else if (entry.method === "MOBILE_PAYMENT_BS") {
        mobilePaymentBsCents += amountCents;
        mobilePaymentBsPaymentsCount += 1;
      }
    }
  }

  let prevSoldCents = 0n;
  for (const n of prevNotes) {
    prevSoldCents += parseCents(n.totalRef.toString());
  }
  let prevCollectedCents = 0n;
  for (const p of prevPayments) {
    prevCollectedCents += parseCents(p.totalRefCanceled.toString());
  }
  const hasPreviousData =
    prevNotes.length > 0 ||
    prevPayments.length > 0 ||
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

  for (const note of chartNotes) {
    const cal = getCaracasCalendarDate(note.issuedAt);
    const key = `${cal.year}-${String(cal.month).padStart(2, "0")}`;
    const bucket = monthBuckets.get(key);
    if (bucket) {
      bucket.soldCents += parseCents(note.totalRef.toString());
      bucket.notesCount += 1;
    }
  }

  for (const payment of chartPayments) {
    const cal = getCaracasCalendarDate(payment.paidAt);
    const key = `${cal.year}-${String(cal.month).padStart(2, "0")}`;
    const bucket = monthBuckets.get(key);
    if (bucket) {
      bucket.collectedCents += parseCents(payment.totalRefCanceled.toString());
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

  // 9.4 & 9.5 Receivables snapshot & collection alerts
  let totalReceivableRefCents = 0n;
  let totalReceivableDivisasCents = 0n;
  let totalOverdueRefCents = 0n;
  let totalOverdueDivisasCents = 0n;
  let totalDueSoonRefCents = 0n;
  let totalDueSoonDivisasCents = 0n;
  let overdueCount = 0;
  let dueSoonCount = 0;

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

  const enrichedOpenNotes = openNotes.map((note) => {
    const pendingRefCents = parseCents(note.pendingRefBalance.toString());
    const pendingDivisasCents = sumPendingDivisasCents(note.items);
    const isOverdue = note.dueDate < todayIso;
    const isDueSoon = !isOverdue && note.dueDate <= dueSoonLimitIso;
    const daysRemaining = diffIsoDays(todayIso, note.dueDate);

    totalReceivableRefCents += pendingRefCents;
    totalReceivableDivisasCents += pendingDivisasCents;

    if (isOverdue) {
      overdueCount += 1;
      totalOverdueRefCents += pendingRefCents;
      totalOverdueDivisasCents += pendingDivisasCents;
    } else if (isDueSoon) {
      dueSoonCount += 1;
      totalDueSoonRefCents += pendingRefCents;
      totalDueSoonDivisasCents += pendingDivisasCents;
    }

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

    return {
      note,
      clientKey,
      pendingRefCents,
      pendingDivisasCents,
      isOverdue,
      isDueSoon,
      daysRemaining,
    };
  });

  const alertCandidates = enrichedOpenNotes.filter(
    (entry) => entry.isOverdue || entry.isDueSoon
  );

  const alerts: CollectionAlertItem[] = alertCandidates
    .slice(0, MAX_ALERTS_IN_DASHBOARD)
    .map((entry) => {
      const clientOpen = clientOpenMap.get(entry.clientKey)!;
      return {
        noteId: entry.note.id,
        noteNumber: entry.note.noteNumber,
        clientId: entry.note.clientId,
        clientName: entry.note.clientNameSnapshot,
        clientPhone: entry.note.client?.phone ?? entry.note.clientPhoneSnapshot,
        dueDate: entry.note.dueDate,
        daysRemaining: entry.daysRemaining,
        isOverdue: entry.isOverdue,
        pendingRefBalance: centsToNumber(entry.pendingRefCents),
        pendingDivisas: centsToNumber(entry.pendingDivisasCents),
        openNotesForClient: clientOpen.openNotesForClient,
        clientPendingRef: centsToNumber(clientOpen.clientPendingRefCents),
        clientPendingDivisas: centsToNumber(clientOpen.clientPendingDivisasCents),
        clientOpenNotes: clientOpen.clientOpenNotes,
      };
    });

  const topProducts: ProductRankingItem[] = Array.from(productMap.values())
    .sort((a, b) => {
      if (b.unitsSold !== a.unitsSold) return b.unitsSold - a.unitsSold;
      if (b.totalCents !== a.totalCents) return b.totalCents > a.totalCents ? 1 : -1;
      return a.description.localeCompare(b.description, "es");
    })
    .slice(0, MAX_RANKING_ITEMS)
    .map((item) => ({
      key: item.key,
      productId: item.productId,
      description: item.description,
      unitsSold: item.unitsSold,
      totalRef: centsToNumber(item.totalCents),
    }));

  const topClients: ClientRankingItem[] = Array.from(clientMap.values())
    .sort((a, b) => {
      if (b.totalCents !== a.totalCents) return b.totalCents > a.totalCents ? 1 : -1;
      if (b.notesCount !== a.notesCount) return b.notesCount - a.notesCount;
      return a.clientName.localeCompare(b.clientName, "es");
    })
    .slice(0, MAX_RANKING_ITEMS)
    .map((item) => ({
      key: item.key,
      clientId: item.clientId,
      clientName: item.clientName,
      notesCount: item.notesCount,
      totalRef: centsToNumber(item.totalCents),
    }));

  const salesByWorker: WorkerRankingItem[] = Array.from(workerMap.values())
    .sort((a, b) => {
      if (b.totalCents !== a.totalCents) return b.totalCents > a.totalCents ? 1 : -1;
      if (b.notesCount !== a.notesCount) return b.notesCount - a.notesCount;
      return a.workerName.localeCompare(b.workerName, "es");
    })
    .slice(0, MAX_RANKING_ITEMS)
    .map((item) => ({
      key: item.key,
      workerId: item.workerId,
      workerName: item.workerName,
      notesCount: item.notesCount,
      totalRef: centsToNumber(item.totalCents),
    }));

  return {
    filters,
    todayIso,
    kpis: {
      totalSoldRef: centsToNumber(soldCents),
      totalCollectedRef: centsToNumber(collectedCents),
      validNotesCount: periodNotes.length,
      convertedQuotesCount: periodConvertedQuotesCount,
      comparison: {
        label: prevRange.label,
        hasPreviousData,
        previousSoldRef: centsToNumber(prevSoldCents),
        previousCollectedRef: centsToNumber(prevCollectedCents),
        previousNotesCount: prevNotes.length,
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
      openCount: openNotes.length,
      overdueCount,
      dueSoonCount,
    },
    alerts,
    totalAlertsCount: alertCandidates.length,
  };
}
