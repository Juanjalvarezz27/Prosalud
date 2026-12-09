// Servicio de almacenamiento, consulta e historial inmutable de tasas BCV (2.1)

import type { BcvRateSource } from "../../generated/prisma/client.js";
import {
  addCaracasDays,
  formatCalendarDateIso,
  getCaracasCalendarDate,
  parseIsoDateString,
} from "../dates.ts";
import { parseRate } from "../money.ts";
import { prisma } from "../prisma.ts";
import { getTargetBcvEffectiveDate } from "./dates.ts";
import { fetchBcvRateWithFallback } from "./providers.ts";
import { checkBcvVariation, type BcvVariationCheck } from "./validation.ts";

export interface SaveBcvRateInput {
  value: string | number;
  effectiveDate: string; // YYYY-MM-DD en America/Caracas
  source: BcvRateSource;
  createdById?: string | null;
}

export interface BcvRateRecord {
  id: string;
  value: string;
  effectiveDate: string;
  source: BcvRateSource;
  createdById: string | null;
  createdByName: string | null;
  createdAt: Date;
}

export interface ActiveBcvRateResult {
  rate: BcvRateRecord;
  targetEffectiveDate: string;
  isOutdated: boolean;
}

const MAX_DECIMALS = 8;

function normalizeRateValue(raw: string | number): string {
  const str = typeof raw === "number" ? String(raw) : raw.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(str)) {
    throw new RangeError("La tasa BCV debe ser un número positivo válido.");
  }
  const num = Number(str);
  if (!Number.isFinite(num) || num <= 0 || num >= 10_000_000_000) {
    throw new RangeError("La tasa BCV debe ser mayor que cero y menor a 10.000.000.000.");
  }
  const decimals = str.includes(".") ? str.split(".")[1].length : 0;
  if (decimals > MAX_DECIMALS) {
    throw new RangeError(`La tasa BCV admite máximo ${MAX_DECIMALS} decimales.`);
  }
  return str;
}

function mapRow(row: {
  id: string;
  value: { toString(): string };
  effectiveDate: string;
  source: BcvRateSource;
  createdById: string | null;
  createdBy?: { name: string } | null;
  createdAt: Date;
}): BcvRateRecord {
  return {
    id: row.id,
    value: row.value.toString(),
    effectiveDate: row.effectiveDate,
    source: row.source,
    createdById: row.createdById,
    createdByName: row.createdBy?.name ?? null,
    createdAt: row.createdAt,
  };
}

// Guarda una nueva tasa sin alterar registros históricos previos (append-only)
export async function saveBcvRate(input: SaveBcvRateInput): Promise<BcvRateRecord> {
  const normalizedValue = normalizeRateValue(input.value);
  parseIsoDateString(input.effectiveDate);

  if (input.source === "MANUAL" && !input.createdById) {
    throw new Error("Una tasa manual requiere identificar al usuario creador.");
  }

  const created = await prisma.bcvRate.create({
    data: {
      value: normalizedValue,
      effectiveDate: input.effectiveDate,
      source: input.source,
      createdById: input.createdById ?? null,
    },
    include: {
      createdBy: { select: { name: true } },
    },
  });

  return mapRow(created);
}

// Resuelve la tasa vigente para `now` según R17 sin aplicar tasas futuras antes de su fecha valor
export async function getActiveBcvRate(
  now: Date | string | number = new Date()
): Promise<ActiveBcvRateResult | null> {
  const targetEffectiveDate = getTargetBcvEffectiveDate(now);

  const exact = await prisma.bcvRate.findFirst({
    where: { effectiveDate: targetEffectiveDate },
    orderBy: { createdAt: "desc" },
    include: { createdBy: { select: { name: true } } },
  });

  if (exact) {
    return {
      rate: mapRow(exact),
      targetEffectiveDate,
      isOutdated: false,
    };
  }

  const fallback = await prisma.bcvRate.findFirst({
    where: { effectiveDate: { lte: targetEffectiveDate } },
    orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }],
    include: { createdBy: { select: { name: true } } },
  });

  if (!fallback) {
    return null;
  }

  // En fin de semana (sábado/domingo), la tasa del viernes sigue vigente sin mostrar aviso de desactualización
  const cal = getCaracasCalendarDate(now);
  const weekday = new Date(Date.UTC(cal.year, cal.month - 1, cal.day)).getUTCDay();
  const isWeekend = weekday === 0 || weekday === 6;
  const fridayIso = formatCalendarDateIso(addCaracasDays(targetEffectiveDate, -3));
  const isOutdated = isWeekend ? fallback.effectiveDate < fridayIso : true;

  return {
    rate: mapRow(fallback),
    targetEffectiveDate,
    isOutdated,
  };
}

// Consulta paginada del historial de tasas BCV
export async function listBcvRates(params: { page: number; pageSize: number }) {
  const page = Math.max(1, Math.trunc(params.page));
  const pageSize = Math.min(50, Math.max(1, Math.trunc(params.pageSize)));
  const skip = (page - 1) * pageSize;

  const [total, rows] = await Promise.all([
    prisma.bcvRate.count(),
    prisma.bcvRate.findMany({
      orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }],
      skip,
      take: pageSize,
      include: { createdBy: { select: { name: true } } },
    }),
  ]);

  return {
    items: rows.map(mapRow),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

// Obtiene la tasa automática (principal con fallback a respaldo) y la persiste de forma idempotente (2.2, 2.3)
export async function syncAutomaticBcvRate(
  now: Date = new Date()
): Promise<{
  status: "created" | "unchanged";
  rate: BcvRateRecord;
  fallbackUsed: boolean;
  primaryError: string | null;
}> {
  const { quote, source, fallbackUsed, primaryError } =
    await fetchBcvRateWithFallback({ now });
  const normalizedValue = normalizeRateValue(quote.value);

  return prisma.$transaction(async (tx) => {
    // Lock transaccional por fecha valor para evitar duplicados bajo concurrencia multi-instancia
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`bcv_sync:${quote.effectiveDate}`}))`;

    const latestOverall = await tx.bcvRate.findFirst({
      orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }],
      select: { value: true },
    });

    const variation = checkBcvVariation(
      normalizedValue,
      latestOverall?.value.toString() ?? null
    );

    if (variation.exceedsThreshold) {
      throw new Error(
        `Tasa automática rechazada: variación de ${variation.variationPercent}% supera el máximo permitido de 35%.`
      );
    }

    const latestForDate = await tx.bcvRate.findFirst({
      where: { effectiveDate: quote.effectiveDate },
      orderBy: { createdAt: "desc" },
      include: { createdBy: { select: { name: true } } },
    });

    // Respetar una tasa MANUAL fijada por el administrador para esta misma fecha valor
    if (latestForDate?.source === "MANUAL") {
      return {
        status: "unchanged" as const,
        rate: mapRow(latestForDate),
        fallbackUsed,
        primaryError,
      };
    }

    if (
      latestForDate &&
      parseRate(latestForDate.value.toString()) === parseRate(normalizedValue)
    ) {
      return {
        status: "unchanged" as const,
        rate: mapRow(latestForDate),
        fallbackUsed,
        primaryError,
      };
    }

    const created = await tx.bcvRate.create({
      data: {
        value: normalizedValue,
        effectiveDate: quote.effectiveDate,
        source,
        createdById: null,
      },
      include: { createdBy: { select: { name: true } } },
    });

    return {
      status: "created" as const,
      rate: mapRow(created),
      fallbackUsed,
      primaryError,
    };
  });
}

// Alias de compatibilidad para 2.2
export async function syncPrimaryBcvRate(now: Date = new Date()) {
  return syncAutomaticBcvRate(now);
}

export const AUTO_SYNC_FRESH_RECHECK_MS = 15 * 60 * 1000;
export const AUTO_SYNC_OUTDATED_RETRY_MS = 2 * 60 * 1000;
export const AUTO_SYNC_ERROR_RETRY_MS = 30 * 1000;
const MANUAL_RETRY_COOLDOWN_MS = 15 * 1000;

export interface AutoSyncAttemptState {
  targetDate: string;
  timestamp: number;
  ok: boolean;
}

let lastAutoSyncAttempt: AutoSyncAttemptState | null = null;
let lastManualRetryAt = 0;
let inFlightSync: Promise<Awaited<ReturnType<typeof syncAutomaticBcvRate>>> | null = null;

// Decide si corresponde consultar las fuentes externas de tasa BCV automáticamente (2.4 / D1)
export function shouldAttemptAutoBcvSync(params: {
  isOutdatedOrMissing: boolean;
  targetDate: string;
  nowMs: number;
  lastAttempt: AutoSyncAttemptState | null;
  latestRateCreatedAtMs?: number | null;
}): boolean {
  const {
    isOutdatedOrMissing,
    targetDate,
    nowMs,
    lastAttempt,
    latestRateCreatedAtMs,
  } = params;

  if (lastAttempt && lastAttempt.targetDate === targetDate) {
    const elapsed = nowMs - lastAttempt.timestamp;
    if (!lastAttempt.ok) {
      return elapsed >= AUTO_SYNC_ERROR_RETRY_MS;
    }
    const minInterval = isOutdatedOrMissing
      ? AUTO_SYNC_OUTDATED_RETRY_MS
      : AUTO_SYNC_FRESH_RECHECK_MS;
    return elapsed >= minInterval;
  }

  // En arranque en frío de una instancia, evita reconsultar si ya se guardó tasa vigente hace < 15 min
  if (!isOutdatedOrMissing && typeof latestRateCreatedAtMs === "number") {
    return nowMs - latestRateCreatedAtMs >= AUTO_SYNC_FRESH_RECHECK_MS;
  }

  return true;
}

function runCoalescedBcvSync(now: Date) {
  if (!inFlightSync) {
    const targetDate = getTargetBcvEffectiveDate(now);
    inFlightSync = syncAutomaticBcvRate(now)
      .then((res) => {
        lastAutoSyncAttempt = {
          targetDate,
          timestamp: Date.now(),
          ok: true,
        };
        return res;
      })
      .catch((err) => {
        lastAutoSyncAttempt = {
          targetDate,
          timestamp: Date.now(),
          ok: false,
        };
        throw err;
      })
      .finally(() => {
        inFlightSync = null;
      });
  }
  return inFlightSync;
}

// Fuerza un intento controlado evitando estampidas repetidas desde UI (2.6)
export async function triggerManualBcvSync(now: Date = new Date()) {
  const nowMs = Date.now();
  if (inFlightSync) {
    return inFlightSync;
  }
  if (nowMs - lastManualRetryAt < MANUAL_RETRY_COOLDOWN_MS) {
    const active = await getActiveBcvRate(now);
    return {
      status: "unchanged" as const,
      rate: active?.rate ?? null,
      fallbackUsed: false,
      primaryError: null,
    };
  }
  lastManualRetryAt = nowMs;
  return runCoalescedBcvSync(now);
}

// Captura bajo demanda al entrar o navegar en el sistema (D1): actualiza sola y nunca bloquea si fallan las APIs
export async function ensureFreshBcvRate(
  now: Date = new Date()
): Promise<{
  active: ActiveBcvRateResult | null;
  syncError: string | null;
}> {
  const current = await getActiveBcvRate(now);
  const targetDate = getTargetBcvEffectiveDate(now);
  const nowMs = Date.now();
  const isOutdatedOrMissing = !current || current.isOutdated;

  const shouldSync = shouldAttemptAutoBcvSync({
    isOutdatedOrMissing,
    targetDate,
    nowMs,
    lastAttempt: lastAutoSyncAttempt,
    latestRateCreatedAtMs: current?.rate.createdAt.getTime() ?? null,
  });

  if (!shouldSync) {
    return { active: current, syncError: null };
  }

  let syncError: string | null = null;
  try {
    await runCoalescedBcvSync(now);
  } catch (err) {
    console.error("[bcv/sync] Error al sincronizar tasa automática:", err);
    syncError =
      err instanceof Error && err.message.startsWith("Tasa automática rechazada:")
        ? err.message
        : "No se pudo consultar la tasa BCV automática en este momento.";
  }

  const updated = await getActiveBcvRate(now);
  return { active: updated, syncError };
}

export type SetManualBcvRateResult =
  | { status: "confirmation_required"; variation: BcvVariationCheck }
  | { status: "created"; rate: BcvRateRecord; variation: BcvVariationCheck };

// Registra una tasa BCV manual por el administrador con confirmación > 35% (2.5)
export async function setManualBcvRate(params: {
  value: string;
  effectiveDate: string;
  confirmLargeVariation: boolean;
  actor: { id: string };
}): Promise<SetManualBcvRateResult> {
  const normalizedValue = normalizeRateValue(params.value);
  parseIsoDateString(params.effectiveDate);

  return prisma.$transaction(async (tx) => {
    // Mismo lock por fecha valor que syncAutomaticBcvRate para evitar race conditions
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`bcv_sync:${params.effectiveDate}`}))`;

    const latestOverall = await tx.bcvRate.findFirst({
      orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }],
      select: { value: true },
    });

    const variation = checkBcvVariation(
      normalizedValue,
      latestOverall?.value.toString() ?? null
    );

    if (variation.exceedsThreshold && !params.confirmLargeVariation) {
      return { status: "confirmation_required", variation };
    }

    const row = await tx.bcvRate.create({
      data: {
        value: normalizedValue,
        effectiveDate: params.effectiveDate,
        source: "MANUAL",
        createdById: params.actor.id,
      },
      include: { createdBy: { select: { name: true } } },
    });

    const created = mapRow(row);
    return { status: "created", rate: created, variation };
  });
}
