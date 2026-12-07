import { prisma } from "../prisma.ts";
import {
  DEFAULT_COMPANY_SETTINGS,
  validateCompanyInput,
  type CompanySettingsData,
  type CompanyValidationInput,
} from "./validation.ts";

export type { CompanySettingsData };

const COMPANY_SINGLETON_ID = "default";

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

// Obtiene la configuración de empresa precargándola automáticamente si aún no existe (8.1)
export async function getCompanySettings(): Promise<CompanySettingsData> {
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

  return { ok: true, data: mapCompanyRow(updated) };
}
