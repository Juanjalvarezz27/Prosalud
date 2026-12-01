// Servicio de almacenamiento, consulta e historial inmutable de tasas BCV (2.1)

import type { BcvRateSource } from "../../generated/prisma/client.js";
import {
  addCaracasDays,
  formatCalendarDateIso,
  getCaracasCalendarDate,
  parseIsoDateString,
} from "../dates.ts";
import { prisma } from "../prisma.ts";
import { recordAudit, type AuditActor } from "../audit/logger.ts";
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
  if (!Number.isFinite(num) || num <= 0) {
    throw new RangeError("La tasa BCV debe ser mayor que cero.");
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

  const latestOverall = await prisma.bcvRate.findFirst({
    orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }],
    select: { value: true },
  });

  const variation = checkBcvVariation(
    normalizedValue,
    latestOverall?.value.toString() ?? null
  );

  if (variation.exceedsThreshold) {
    await prisma.auditLog.create({
      data: {
        action: "BCV_AUTO_REJECTED",
        entity: "BcvRate",
        entityId: null,
        detail: `Tasa automática rechazada (${quote.provider}): ${normalizedValue} Bs/$ varía ${variation.variationPercent}% respecto a ${variation.previousValue} (máx. 35%).`,
        metadata: {
          provider: quote.provider,
          source,
          effectiveDate: quote.effectiveDate,
          rejectedValue: normalizedValue,
          previousValue: variation.previousValue,
          variationPercent: variation.variationPercent,
        },
        actorId: null,
        actorName: "Sistema",
      },
    });

    throw new Error(
      `Tasa automática rechazada: variación de ${variation.variationPercent}% supera el máximo permitido de 35%.`
    );
  }

  const latestForDate = await prisma.bcvRate.findFirst({
    where: { effectiveDate: quote.effectiveDate },
    orderBy: { createdAt: "desc" },
    include: { createdBy: { select: { name: true } } },
  });

  if (latestForDate && Number(latestForDate.value.toString()) === Number(normalizedValue)) {
    return {
      status: "unchanged",
      rate: mapRow(latestForDate),
      fallbackUsed,
      primaryError,
    };
  }

  const rate = await saveBcvRate({
    value: normalizedValue,
    effectiveDate: quote.effectiveDate,
    source,
  });

  if (fallbackUsed) {
    await prisma.auditLog.create({
      data: {
        action: "BCV_FALLBACK_USED",
        entity: "BcvRate",
        entityId: rate.id,
        detail: `Fuente principal falló (${primaryError ?? "error desconocido"}). Se registró tasa desde respaldo (${quote.provider}): ${rate.value} Bs/$ (${rate.effectiveDate}).`,
        metadata: {
          provider: quote.provider,
          effectiveDate: rate.effectiveDate,
          value: rate.value,
          primaryError,
        },
        actorId: null,
        actorName: "Sistema",
      },
    });
  }

  return {
    status: "created",
    rate,
    fallbackUsed,
    primaryError,
  };
}

// Alias de compatibilidad para 2.2
export async function syncPrimaryBcvRate(now: Date = new Date()) {
  return syncAutomaticBcvRate(now);
}

const AUTO_SYNC_COOLDOWN_MS = 15 * 60 * 1000;
let lastAttemptByTargetDate: { targetDate: string; timestamp: number } | null = null;
let inFlightSync: Promise<void> | null = null;

// Captura bajo demanda al entrar al sistema (D1): evita llamadas repetidas y nunca bloquea si fallan las APIs
export async function ensureFreshBcvRate(
  now: Date = new Date()
): Promise<{
  active: ActiveBcvRateResult | null;
  syncError: string | null;
}> {
  const current = await getActiveBcvRate(now);
  if (current && !current.isOutdated) {
    return { active: current, syncError: null };
  }

  const targetDate = getTargetBcvEffectiveDate(now);
  const nowMs = Date.now();
  const inCooldown =
    lastAttemptByTargetDate?.targetDate === targetDate &&
    nowMs - lastAttemptByTargetDate.timestamp < AUTO_SYNC_COOLDOWN_MS;

  if (inCooldown) {
    return { active: current, syncError: null };
  }

  let syncError: string | null = null;
  try {
    if (!inFlightSync) {
      lastAttemptByTargetDate = { targetDate, timestamp: nowMs };
      inFlightSync = syncAutomaticBcvRate(now)
        .then(() => undefined)
        .finally(() => {
          inFlightSync = null;
        });
    }
    await inFlightSync;
  } catch (err) {
    syncError = err instanceof Error ? err.message : String(err);
  }

  const updated = await getActiveBcvRate(now);
  return { active: updated, syncError };
}

export type SetManualBcvRateResult =
  | { status: "confirmation_required"; variation: BcvVariationCheck }
  | { status: "created"; rate: BcvRateRecord; variation: BcvVariationCheck };

// Registra una tasa BCV manual por el administrador con confirmación > 35% y auditoría R14 (2.5)
export async function setManualBcvRate(params: {
  value: string;
  effectiveDate: string;
  confirmLargeVariation: boolean;
  actor: AuditActor;
}): Promise<SetManualBcvRateResult> {
  const normalizedValue = normalizeRateValue(params.value);
  parseIsoDateString(params.effectiveDate);

  const latestOverall = await prisma.bcvRate.findFirst({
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

  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.bcvRate.create({
      data: {
        value: normalizedValue,
        effectiveDate: params.effectiveDate,
        source: "MANUAL",
        createdById: params.actor.id,
      },
      include: { createdBy: { select: { name: true } } },
    });

    await recordAudit({
      actor: params.actor,
      action: "BCV_RATE_MANUAL",
      entity: "BcvRate",
      entityId: row.id,
      detail: `Tasa BCV manual fijada en ${normalizedValue} Bs/$ (vigencia ${params.effectiveDate})${
        variation.exceedsThreshold
          ? ` con variación confirmada de ${variation.variationPercent}%`
          : ""
      }.`,
      metadata: {
        value: normalizedValue,
        effectiveDate: params.effectiveDate,
        previousValue: variation.previousValue,
        variationPercent: variation.variationPercent,
        confirmedLargeVariation: variation.exceedsThreshold,
      },
      tx,
    });

    return mapRow(row);
  });

  return { status: "created", rate: created, variation };
}
