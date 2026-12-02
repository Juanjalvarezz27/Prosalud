import type { PaymentMethodType } from "../../generated/prisma/client.js";
import { parseCents, type Cents } from "../money.ts";

export interface RawPaymentMethodEntry {
  method: PaymentMethodType;
  amount: string | number;
  reference?: string | null;
}

export interface ValidatedPaymentMethodEntry {
  method: PaymentMethodType;
  amountCents: Cents;
  reference: string | null;
}

const REFERENCE_REGEX = /^[A-Za-z0-9]{4,30}$/;
export const MAX_PAYMENT_METHODS = 20;

// R18: Valida medios de pago, montos (> 0, máx 2 decimales) y referencia alfanumérica (4..30)
export function validatePaymentMethods(
  rawMethods: RawPaymentMethodEntry[]
):
  | {
      ok: true;
      methods: ValidatedPaymentMethodEntry[];
      cashUsdCents: Cents;
      bsCents: Cents;
    }
  | { ok: false; error: string } {
  if (!Array.isArray(rawMethods) || rawMethods.length === 0) {
    return {
      ok: false,
      error: "Debes indicar al menos un medio de pago.",
    };
  }

  if (rawMethods.length > MAX_PAYMENT_METHODS) {
    return {
      ok: false,
      error: `No se permiten más de ${MAX_PAYMENT_METHODS} medios de pago por abono.`,
    };
  }

  const validated: ValidatedPaymentMethodEntry[] = [];
  let cashUsdCents = 0n;
  let bsCents = 0n;

  for (const raw of rawMethods) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { ok: false, error: "Formato de medio de pago inválido." };
    }
    if (
      raw.method !== "CASH_USD" &&
      raw.method !== "TRANSFER_BS" &&
      raw.method !== "MOBILE_PAYMENT_BS"
    ) {
      return { ok: false, error: "Medio de pago inválido." };
    }

    let amountCents: Cents;
    try {
      amountCents = parseCents(raw.amount);
    } catch {
      return {
        ok: false,
        error: "El monto de cada medio de pago debe tener como máximo 2 decimales.",
      };
    }

    if (amountCents <= 0n) {
      return {
        ok: false,
        error: "Cada monto de pago debe ser mayor que 0,00.",
      };
    }

    let reference: string | null = null;
    if (raw.method === "TRANSFER_BS" || raw.method === "MOBILE_PAYMENT_BS") {
      const cleanedRef = typeof raw.reference === "string" ? raw.reference.trim() : "";
      if (!REFERENCE_REGEX.test(cleanedRef)) {
        return {
          ok: false,
          error:
            "La referencia de transferencia o pago móvil debe tener entre 4 y 30 caracteres alfanuméricos sin espacios.",
        };
      }
      reference = cleanedRef.toUpperCase();
      bsCents += amountCents;
    } else {
      cashUsdCents += amountCents;
    }

    validated.push({
      method: raw.method,
      amountCents,
      reference,
    });
  }

  return {
    ok: true,
    methods: validated,
    cashUsdCents,
    bsCents,
  };
}
