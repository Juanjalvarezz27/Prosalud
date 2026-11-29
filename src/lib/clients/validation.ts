import {
  normalizeClientName,
  normalizeRif,
  normalizeWhatsappPhone,
} from "./normalize.ts";

export const CLIENT_NAME_MIN = 2;
export const CLIENT_NAME_MAX = 150;
export const CLIENT_ADDRESS_MAX = 300;

export interface ClientValidationInput {
  name: unknown;
  rif: unknown;
  address?: unknown;
  phone?: unknown;
}

export interface ValidatedClientData {
  name: string;
  rif: string;
  normalizedRif: string;
  address: string | null;
  phone: string | null;
}

export type ClientValidationResult =
  | { ok: true; data: ValidatedClientData }
  | { ok: false; error: string; field: "name" | "rif" | "address" | "phone" };

// Valida creación y edición de clientes según R18 y 4.3 (misma regla en UI y servidor)
export function validateClientInput(input: ClientValidationInput): ClientValidationResult {
  const rawName = typeof input.name === "string" ? normalizeClientName(input.name) : "";
  if (rawName.length < CLIENT_NAME_MIN || rawName.length > CLIENT_NAME_MAX) {
    return {
      ok: false,
      field: "name",
      error: `El nombre del cliente debe tener entre ${CLIENT_NAME_MIN} y ${CLIENT_NAME_MAX} caracteres.`,
    };
  }

  const rawRif = typeof input.rif === "string" ? input.rif : "";
  const rifResult = normalizeRif(rawRif);
  if (!rifResult.valid) {
    return {
      ok: false,
      field: "rif",
      error: rifResult.error,
    };
  }

  if (
    input.address !== undefined &&
    input.address !== null &&
    typeof input.address !== "string"
  ) {
    return {
      ok: false,
      field: "address",
      error: "La dirección debe ser un texto válido.",
    };
  }

  const rawAddress = typeof input.address === "string" ? input.address.trim() : "";
  if (rawAddress.length > CLIENT_ADDRESS_MAX) {
    return {
      ok: false,
      field: "address",
      error: `La dirección no puede superar ${CLIENT_ADDRESS_MAX} caracteres.`,
    };
  }

  if (
    input.phone !== undefined &&
    input.phone !== null &&
    typeof input.phone !== "string"
  ) {
    return {
      ok: false,
      field: "phone",
      error: "El teléfono debe ser un texto válido.",
    };
  }

  const phoneResult = normalizeWhatsappPhone(
    typeof input.phone === "string" ? input.phone : null
  );
  if (!phoneResult.valid) {
    return {
      ok: false,
      field: "phone",
      error: phoneResult.error,
    };
  }

  return {
    ok: true,
    data: {
      name: rawName,
      rif: rifResult.rif,
      normalizedRif: rifResult.normalizedRif,
      address: rawAddress ? rawAddress : null,
      phone: phoneResult.phone,
    },
  };
}
