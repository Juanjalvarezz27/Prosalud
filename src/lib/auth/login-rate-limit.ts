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
