import { prisma } from "../prisma.ts";
import {
  DEFAULT_COMPANY_SETTINGS,
  validateCompanyInput,
  type CompanySettingsData,
  type CompanyValidationInput,
} from "./validation.ts";

export type { CompanySettingsData };

const COMPANY_SINGLETON_ID = "default";
const COMPANY_CACHE_TAG = "company-settings";
const COMPANY_MEMORY_TTL_MS = 5 * 60 * 1000;

let memoryCompanyCache: { data: CompanySettingsData; expiresAt: number } | null = null;

function mapCompanyRow(row: {
  id: string;
  businessName: string;
  rif: string;
  address: string;
  phones: string | null;
  logoDataUrl: string | null;
  updatedAt: Date;
}): CompanySettingsData {
  return {
    id: row.id,
    businessName: row.businessName,
    rif: row.rif,
    address: row.address,
    phones: row.phones,
    logoDataUrl: row.logoDataUrl,
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function fetchCompanySettingsFromDb(): Promise<CompanySettingsData> {
  const existing = await prisma.companySettings.findUnique({
    where: { id: COMPANY_SINGLETON_ID },
  });

  if (existing) {
    return mapCompanyRow(existing);
  }

  const created = await prisma.companySettings.upsert({
    where: { id: COMPANY_SINGLETON_ID },
    update: {},
    create: {
      id: COMPANY_SINGLETON_ID,
      businessName: DEFAULT_COMPANY_SETTINGS.businessName,
      rif: DEFAULT_COMPANY_SETTINGS.rif,
      address: DEFAULT_COMPANY_SETTINGS.address,
      phones: DEFAULT_COMPANY_SETTINGS.phones,
      logoDataUrl: DEFAULT_COMPANY_SETTINGS.logoDataUrl,
    },
  });

  return mapCompanyRow(created);
}

// Obtiene la configuración de empresa cacheada en servidor (8.1)
export async function getCompanySettings(): Promise<CompanySettingsData> {
  if (memoryCompanyCache && memoryCompanyCache.expiresAt > Date.now()) {
    return memoryCompanyCache.data;
  }

  let data: CompanySettingsData;
  try {
    const nextCache = await import("next/cache.js");
    const getCached = nextCache.unstable_cache(
      fetchCompanySettingsFromDb,
      [COMPANY_CACHE_TAG],
      { tags: [COMPANY_CACHE_TAG], revalidate: 3600 }
    );
    data = await getCached();
  } catch {
    data = await fetchCompanySettingsFromDb();
  }

  memoryCompanyCache = {
    data,
    expiresAt: Date.now() + COMPANY_MEMORY_TTL_MS,
  };
  return data;
}

// Actualiza los datos de empresa (solo ADMIN desde API / modal)
export async function updateCompanySettings(
  input: CompanyValidationInput
): Promise<
  | { ok: true; data: CompanySettingsData }
  | { ok: false; error: string; field: string; status: number }
> {
  const validated = validateCompanyInput(input);
  if (!validated.ok) {
    return {
      ok: false,
      error: validated.error,
      field: validated.field,
      status: 400,
    };
  }

  const updated = await prisma.companySettings.upsert({
    where: { id: COMPANY_SINGLETON_ID },
    create: {
      id: COMPANY_SINGLETON_ID,
      ...validated.data,
    },
    update: {
      businessName: validated.data.businessName,
      rif: validated.data.rif,
      address: validated.data.address,
      phones: validated.data.phones,
      logoDataUrl: validated.data.logoDataUrl,
    },
  });

  const mapped = mapCompanyRow(updated);
  memoryCompanyCache = {
    data: mapped,
    expiresAt: Date.now() + COMPANY_MEMORY_TTL_MS,
  };

  try {
    const nextCache = await import("next/cache.js");
    nextCache.revalidateTag(COMPANY_CACHE_TAG, "max");
  } catch {
    // Ignora fuera de contexto Next.js
  }

  return { ok: true, data: mapped };
}
