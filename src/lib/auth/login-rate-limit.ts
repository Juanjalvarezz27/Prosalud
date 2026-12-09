import { prisma } from "../prisma.ts";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS_PER_PAIR = 10;
const MAX_ATTEMPTS_PER_EMAIL = 15;
const MAX_ATTEMPTS_PER_IP = 30;
const MAX_ENTRIES = 2_000;

interface AttemptBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, AttemptBucket>();

function pruneExpired(nowMs: number) {
  if (buckets.size < MAX_ENTRIES) return;
  for (const [k, v] of buckets) {
    if (v.resetAt <= nowMs) buckets.delete(k);
  }
  while (buckets.size >= MAX_ENTRIES) {
    const oldestKey = buckets.keys().next().value;
    if (!oldestKey) break;
    buckets.delete(oldestKey);
  }
}

function getActiveBucket(key: string, nowMs: number): AttemptBucket | null {
  const b = buckets.get(key);
  if (!b) return null;
  if (b.resetAt <= nowMs) {
    buckets.delete(key);
    return null;
  }
  return b;
}

function incrementBucket(key: string, nowMs: number) {
  pruneExpired(nowMs);
  const existing = getActiveBucket(key, nowMs);
  if (existing) {
    existing.count += 1;
    return;
  }
  buckets.set(key, { count: 1, resetAt: nowMs + WINDOW_MS });
}

export function extractClientIp(request: Request): string {
  // Prioriza cabeceras inyectadas por la plataforma antes que x-forwarded-for falsificable
  const vercelIp = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercelIp) return vercelIp.slice(0, 64);

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);

  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  return "local";
}

// Limita intentos fallidos en memoria por IP+correo, correo e IP (protección anti fuerza bruta en instancia)
export function checkLoginRateLimit(
  ip: string,
  email: string,
  nowMs = Date.now()
): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  const pair = getActiveBucket(`pair:${ip}:${email}`, nowMs);
  if (pair && pair.count >= MAX_ATTEMPTS_PER_PAIR) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((pair.resetAt - nowMs) / 1000)),
    };
  }
  const emailBucket = getActiveBucket(`email:${email}`, nowMs);
  if (emailBucket && emailBucket.count >= MAX_ATTEMPTS_PER_EMAIL) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((emailBucket.resetAt - nowMs) / 1000)),
    };
  }
  const ipBucket = getActiveBucket(`ip:${ip}`, nowMs);
  if (ipBucket && ipBucket.count >= MAX_ATTEMPTS_PER_IP) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((ipBucket.resetAt - nowMs) / 1000)),
    };
  }
  return { allowed: true };
}

export function recordLoginFailure(ip: string, email: string, nowMs = Date.now()) {
  incrementBucket(`pair:${ip}:${email}`, nowMs);
  incrementBucket(`email:${email}`, nowMs);
  incrementBucket(`ip:${ip}`, nowMs);
}

export function clearLoginFailures(ip: string, email: string) {
  buckets.delete(`pair:${ip}:${email}`);
  buckets.delete(`email:${email}`);
}

// Rate limiter persistente en PostgreSQL para entorno serverless (limita por par IP+correo e IP, evitando DoS global por correo)
export async function checkLoginRateLimitDb(
  ip: string,
  email: string,
  nowMs = Date.now()
): Promise<{ allowed: true } | { allowed: false; retryAfterSeconds: number }> {
  const pairKey = `pair:${ip}:${email}`.slice(0, 255);
  const ipKey = `ip:${ip}`.slice(0, 255);
  const now = new Date(nowMs);

  try {
    const rows = await prisma.loginRateLimit.findMany({
      where: { key: { in: [pairKey, ipKey] }, resetAt: { gt: now } },
      select: { key: true, count: true, resetAt: true },
    });

    for (const row of rows) {
      const limit = row.key === pairKey ? MAX_ATTEMPTS_PER_PAIR : MAX_ATTEMPTS_PER_IP;
      if (row.count >= limit) {
        return {
          allowed: false,
          retryAfterSeconds: Math.max(
            1,
            Math.ceil((row.resetAt.getTime() - nowMs) / 1000)
          ),
        };
      }
    }
    return { allowed: true };
  } catch {
    return checkLoginRateLimit(ip, email, nowMs);
  }
}

export async function recordLoginFailureDb(
  ip: string,
  email: string,
  nowMs = Date.now()
): Promise<void> {
  const pairKey = `pair:${ip}:${email}`.slice(0, 255);
  const ipKey = `ip:${ip}`.slice(0, 255);
  const now = new Date(nowMs);
  const resetAt = new Date(nowMs + WINDOW_MS);

  try {
    await Promise.all(
      [pairKey, ipKey].map((key) =>
        prisma.$executeRaw`
          INSERT INTO "LoginRateLimit" ("key", "count", "resetAt")
          VALUES (${key}, 1, ${resetAt})
          ON CONFLICT ("key") DO UPDATE
          SET
            "count" = CASE
              WHEN "LoginRateLimit"."resetAt" <= ${now} THEN 1
              ELSE "LoginRateLimit"."count" + 1
            END,
            "resetAt" = CASE
              WHEN "LoginRateLimit"."resetAt" <= ${now} THEN ${resetAt}
              ELSE "LoginRateLimit"."resetAt"
            END
        `
      )
    );
    if (Math.random() < 0.05) {
      void prisma.loginRateLimit
        .deleteMany({ where: { resetAt: { lte: now } } })
        .catch(() => {});
    }
  } catch {
    recordLoginFailure(ip, email, nowMs);
  }
}

export async function clearLoginFailuresDb(ip: string, email: string): Promise<void> {
  const pairKey = `pair:${ip}:${email}`.slice(0, 255);
  try {
    await prisma.loginRateLimit.deleteMany({ where: { key: pairKey } });
  } catch {
    clearLoginFailures(ip, email);
  }
}
