// Validaciones y formateadores estrictos SENIAT (RIF, domicilio fiscal, correlativos y N° de control)

import type {
  CondicionPagoFiscal,
  FormatoPapelFiscal,
  ModoEmisionFiscal,
  ModoPrecioCatalogoFiscal,
  TipoContribuyenteFiscal,
  TipoDocumentoFiscal,
  TipoImpuestoFiscal,
} from "./types.ts";

export const VENEZUELA_RIF_REGEX = /^[VEJGP]-\d{7,9}(-\d)?$/;

export function normalizeRifFiscal(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, "");
  if (/^[VEJGP]\d{7,9}(-\d)?$/.test(cleaned)) {
    return `${cleaned[0]}-${cleaned.slice(1)}`;
  }
  return cleaned;
}

export function isValidVenezuelanRif(raw: string): boolean {
  const normalized = normalizeRifFiscal(raw);
  return VENEZUELA_RIF_REGEX.test(normalized);
}

export function formatCorrelativo(
  numero: number,
  digitos: number,
  serie = ""
): string {
  const safeDigits = Math.max(1, Math.min(12, Math.trunc(digitos)));
  const padded = String(Math.max(0, Math.trunc(numero))).padStart(safeDigits, "0");
  return `${serie}${padded}`;
}

export function formatNumeroControl(
  numero: number,
  digitos: number,
  prefijo = "00-"
): string {
  const safeDigits = Math.max(1, Math.min(12, Math.trunc(digitos)));
  const padded = String(Math.max(0, Math.trunc(numero))).padStart(safeDigits, "0");
  return `${prefijo}${padded}`;
}

// Extrae la parte numérica final de un N° de control para sincronizar el siguiente correlativo
export function extractControlNumericSuffix(
  numeroControl: string,
  prefijo: string
): number | null {
  const trimmed = numeroControl.trim();
  const body =
    prefijo && trimmed.startsWith(prefijo)
      ? trimmed.slice(prefijo.length)
      : trimmed;
  if (!/^\d+$/.test(body)) return null;
  const parsed = Number.parseInt(body, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function isValidTipoDocumento(v: unknown): v is TipoDocumentoFiscal {
  return v === "FACTURA" || v === "NOTA_CREDITO" || v === "NOTA_DEBITO";
}

export function isValidCondicionPago(v: unknown): v is CondicionPagoFiscal {
  return v === "CONTADO" || v === "CREDITO";
}

export function isValidTipoImpuesto(v: unknown): v is TipoImpuestoFiscal {
  return v === "GRAVADO_16" || v === "REDUCIDO_8" || v === "EXENTO";
}

export function isValidTipoContribuyente(
  v: unknown
): v is TipoContribuyenteFiscal {
  return v === "ORDINARIO" || v === "ESPECIAL";
}

export function isValidModoPrecioCatalogo(
  v: unknown
): v is ModoPrecioCatalogoFiscal {
  return v === "MAS_IVA" || v === "IVA_INCLUIDO";
}

export function isValidModoEmision(v: unknown): v is ModoEmisionFiscal {
  return v === "FORMA_LIBRE_FISICA" || v === "DIGITAL_API";
}

export function isValidFormatoPapel(v: unknown): v is FormatoPapelFiscal {
  return v === "CARTA" || v === "MEDIA_CARTA" || v === "PERSONALIZADO";
}

export interface ValidateFiscalClientResult {
  ok: true;
  clienteNombre: string;
  clienteRif: string;
  clienteDomicilioFiscal: string;
  clienteTelefono: string;
}

export interface ValidationFailure {
  ok: false;
  error: string;
  field?: string;
}

// Valida los datos obligatorios del cliente exigidos por Providencia 0071
export function validateFiscalClientData(input: {
  clienteNombre?: unknown;
  clienteRif?: unknown;
  clienteDomicilioFiscal?: unknown;
  clienteTelefono?: unknown;
}): ValidateFiscalClientResult | ValidationFailure {
  const clienteNombre =
    typeof input.clienteNombre === "string" ? input.clienteNombre.trim() : "";
  if (clienteNombre.length < 2 || clienteNombre.length > 180) {
    return {
      ok: false,
      field: "clienteNombre",
      error: "La razón social o nombre del cliente es obligatoria (2 a 180 caracteres).",
    };
  }

  const rawRif =
    typeof input.clienteRif === "string" ? input.clienteRif.trim() : "";
  const clienteRif = normalizeRifFiscal(rawRif);
  if (!isValidVenezuelanRif(clienteRif)) {
    return {
      ok: false,
      field: "clienteRif",
      error:
        "El RIF o Cédula del cliente no cumple el formato venezolano válido (ej. J-50435652-2 o V-12345678).",
    };
  }

  const clienteDomicilioFiscal =
    typeof input.clienteDomicilioFiscal === "string"
      ? input.clienteDomicilioFiscal.trim()
      : "";
  if (clienteDomicilioFiscal.length < 5 || clienteDomicilioFiscal.length > 350) {
    return {
      ok: false,
      field: "clienteDomicilioFiscal",
      error:
        "El domicilio fiscal del cliente es obligatorio para emitir documentos fiscales (mínimo 5 caracteres).",
    };
  }

  const clienteTelefono =
    typeof input.clienteTelefono === "string"
      ? input.clienteTelefono.trim()
      : "";
  if (clienteTelefono.length < 7 || clienteTelefono.length > 40) {
    return {
      ok: false,
      field: "clienteTelefono",
      error: "El teléfono del cliente es obligatorio (7 a 40 caracteres).",
    };
  }

  return {
    ok: true,
    clienteNombre,
    clienteRif,
    clienteDomicilioFiscal,
    clienteTelefono,
  };
}

export function validateMotivoAnulacionFiscal(
  raw: unknown
): { ok: true; motivo: string } | ValidationFailure {
  const motivo = typeof raw === "string" ? raw.trim() : "";
  if (motivo.length < 10 || motivo.length > 500) {
    return {
      ok: false,
      field: "motivoAnulacion",
      error: "El motivo de anulación es obligatorio (entre 10 y 500 caracteres).",
    };
  }
  return { ok: true, motivo };
}

export function validateNumeroControlInput(
  raw: unknown
): { ok: true; numeroControl: string } | ValidationFailure {
  const numeroControl = typeof raw === "string" ? raw.trim() : "";
  if (numeroControl.length < 3 || numeroControl.length > 40) {
    return {
      ok: false,
      field: "numeroControl",
      error: "El N° de Control es obligatorio (3 a 40 caracteres, ej. 00-00000001).",
    };
  }
  if (!/^[A-Z0-9-]+$/i.test(numeroControl)) {
    return {
      ok: false,
      field: "numeroControl",
      error: "El N° de Control solo admite letras, dígitos y guiones.",
    };
  }
  return { ok: true, numeroControl: numeroControl.toUpperCase() };
}
