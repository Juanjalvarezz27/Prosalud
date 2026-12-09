import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.ts";

// Mantiene una única instancia de PrismaClient entre recargas HMR en desarrollo
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

// Inicializa PrismaClient con el adaptador oficial de PostgreSQL
function createPrismaClient() {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) {
    throw new Error("DATABASE_URL no está definida en las variables de entorno.");
  }

  // Evita el warning de pg v8 sobre sslmode=require manteniendo verificación completa
  const connectionString =
    rawUrl.includes("sslmode=require") && !rawUrl.includes("uselibpqcompat=")
      ? rawUrl.replace("sslmode=require", "sslmode=verify-full")
      : rawUrl;

  const maxPoolConnections = Number(
    process.env.PG_POOL_MAX ?? (process.env.NODE_ENV === "production" ? 3 : 5)
  );
  const clampedMax =
    Number.isFinite(maxPoolConnections) && maxPoolConnections > 0
      ? Math.min(Math.floor(maxPoolConnections), 20)
      : 3;
  const adapter = new PrismaPg({
    connectionString,
    max: clampedMax,
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: true,
    keepAlive: process.env.NODE_ENV !== "production",
    keepAliveInitialDelayMillis: 10_000,
  });
  return new PrismaClient({ adapter });
}

const cachedPrisma = globalForPrisma.prisma;
// Si PrismaClient fue regenerado tras HMR, descarta la instancia previa desactualizada
const isStaleClient =
  cachedPrisma !== undefined &&
  (!(cachedPrisma instanceof PrismaClient) ||
    typeof (cachedPrisma as unknown as { client?: { findUnique?: unknown } }).client
      ?.findUnique !== "function");
if (isStaleClient) {
  void (cachedPrisma as PrismaClient).$disconnect().catch(() => {});
}

export const prisma = !isStaleClient && cachedPrisma ? cachedPrisma : createPrismaClient();

globalForPrisma.prisma = prisma;
