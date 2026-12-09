import {
  formatPhoneDisplay,
  normalizeClientName,
  normalizeRif,
  normalizeWhatsappPhone,
} from "../clients/normalize.ts";

export const COMPANY_NAME_MIN = 2;
export const COMPANY_NAME_MAX = 150;
export const COMPANY_ADDRESS_MAX = 300;
export const COMPANY_PHONES_MAX = 120;
export const COMPANY_LOGO_MAX_BYTES = 512 * 1024;
export const COMPANY_LOGO_MAX_DATA_URL_LEN = 750_000;

export const DEFAULT_COMPANY_SETTINGS = {
  businessName: "ProSalud Servicios Integrales, C.A.",
  rif: "J-50435652-2",
  address:
    "Av 6 Edif Chama Piso 1 Apt A-1, Sector Las Acacias, Pquia Juan Ignacio Montilla, Mcipio Valera, Trujillo, Zona Postal 3101",
  phones: "+58 412-2230842",
  logoDataUrl: null as string | null,
} as const;

export interface CompanyValidationInput {
  businessName: unknown;
  rif: unknown;
  address: unknown;
  phones?: unknown;
  logoDataUrl?: unknown;
}

export interface ValidatedCompanyData {
  businessName: string;
  rif: string;
  address: string;
  phones: string | null;
  logoDataUrl: string | null;
}

export interface CompanySettingsData extends ValidatedCompanyData {
  id: string;
  updatedAt: string;
}

export type CompanyValidationResult =
  | { ok: true; data: ValidatedCompanyData }
  | {
      ok: false;
      error: string;
      field: "businessName" | "rif" | "address" | "phones" | "logoDataUrl";
    };

const VALID_LOGO_DATA_URL_RE =
  /^data:image\/(?:png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/i;

// Normaliza uno o varios teléfonos venezolanos separados por "/" o ","
export function normalizeCompanyPhones(
  raw: unknown
): { valid: true; phones: string | null } | { valid: false; error: string } {
  if (raw === null || raw === undefined) {
    return { valid: true, phones: null };
  }
  if (typeof raw !== "string") {
    return { valid: false, error: "El campo de teléfonos debe ser un texto válido." };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, phones: null };
  }

  const parts = trimmed
    .split(/[\/,]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    return { valid: true, phones: null };
  }

  const formatted: string[] = [];
  for (const part of parts) {
    const check = normalizeWhatsappPhone(part);
    if (!check.valid || !check.phone) {
      return {
        valid: false,
        error:
          "Cada teléfono debe tener formato venezolano válido (ej. +58 412-2230842 o 0412-2230842).",
      };
    }
    const pretty = formatPhoneDisplay(check.phone);
    if (!formatted.includes(pretty)) {
      formatted.push(pretty);
    }
  }

  const joined = formatted.join(" / ");
  if (joined.length > COMPANY_PHONES_MAX) {
    return {
      valid: false,
      error: `Los teléfonos no pueden superar los ${COMPANY_PHONES_MAX} caracteres.`,
    };
  }

  return { valid: true, phones: joined };
}

// Valida datos editables de configuración de empresa (8.1 / R18)
export function validateCompanyInput(
  input: CompanyValidationInput
): CompanyValidationResult {
  const businessName =
    typeof input.businessName === "string"
      ? normalizeClientName(input.businessName)
      : "";

  if (
    businessName.length < COMPANY_NAME_MIN ||
    businessName.length > COMPANY_NAME_MAX
  ) {
    return {
      ok: false,
      field: "businessName",
      error: `La razón social debe tener entre ${COMPANY_NAME_MIN} y ${COMPANY_NAME_MAX} caracteres.`,
    };
  }

  const rawRif = typeof input.rif === "string" ? input.rif : "";
  const rifCheck = normalizeRif(rawRif);
  if (!rifCheck.valid) {
    return {
      ok: false,
      field: "rif",
      error: rifCheck.error,
    };
  }

  if (typeof input.address !== "string") {
    return {
      ok: false,
      field: "address",
      error: "La dirección fiscal es obligatoria.",
    };
  }

  const address = input.address.trim().replace(/\s+/g, " ");
  if (address.length < 5 || address.length > COMPANY_ADDRESS_MAX) {
    return {
      ok: false,
      field: "address",
      error: `La dirección debe tener entre 5 y ${COMPANY_ADDRESS_MAX} caracteres.`,
    };
  }

  const phonesCheck = normalizeCompanyPhones(input.phones);
  if (!phonesCheck.valid) {
    return {
      ok: false,
      field: "phones",
      error: phonesCheck.error,
    };
  }

  let logoDataUrl: string | null = null;
  if (input.logoDataUrl !== undefined && input.logoDataUrl !== null && input.logoDataUrl !== "") {
    if (typeof input.logoDataUrl !== "string") {
      return {
        ok: false,
        field: "logoDataUrl",
        error: "El formato del logo no es válido.",
      };
    }
    const trimmedLogo = input.logoDataUrl.trim();
    const base64Part = trimmedLogo.split(",")[1] ?? "";
    const paddingChars = base64Part.endsWith("==") ? 2 : base64Part.endsWith("=") ? 1 : 0;
    const decodedBytes = Math.floor((base64Part.length * 3) / 4) - paddingChars;
    if (
      trimmedLogo.length > COMPANY_LOGO_MAX_DATA_URL_LEN ||
      decodedBytes > COMPANY_LOGO_MAX_BYTES ||
      !VALID_LOGO_DATA_URL_RE.test(trimmedLogo)
    ) {
      return {
        ok: false,
        field: "logoDataUrl",
        error:
          "El logo debe ser una imagen PNG o JPG válida de máximo 512 KB.",
      };
    }
    logoDataUrl = trimmedLogo;
  }

  return {
    ok: true,
    data: {
      businessName,
      rif: rifCheck.rif,
      address,
      phones: phonesCheck.phones,
      logoDataUrl,
    },
  };
}
