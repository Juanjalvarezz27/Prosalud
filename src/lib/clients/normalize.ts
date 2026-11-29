// Normalización y formato de datos de clientes (4.2, 4.3, R18)

const RIF_PREFIXES = new Set(["V", "E", "J", "G", "P", "C"]);

export type NormalizeRifResult =
  | { valid: true; rif: string; normalizedRif: string }
  | { valid: false; error: string };

export type NormalizePhoneResult =
  | { valid: true; phone: string | null }
  | { valid: false; error: string };

export function normalizeClientName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

export function normalizeRifSearchKey(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

// Valida RIF/documento venezolano (V, E, J, G, P o C + número) y genera clave única sin guiones
export function normalizeRif(raw: string): NormalizeRifResult {
  const cleaned = raw.trim().toUpperCase().replace(/[\s.-]+/g, "");
  if (!cleaned) {
    return {
      valid: false,
      error: "El RIF o documento es obligatorio (ej. J-12345678-9 o V-12345678).",
    };
  }

  const match = /^([VEJGPC])(\d+)$/.exec(cleaned);
  if (!match) {
    return {
      valid: false,
      error:
        "El RIF o documento debe iniciar con V, E, J, G, P o C seguido solo de números (ej. J-12345678-9).",
    };
  }

  const prefix = match[1];
  const digits = match[2];

  if (!RIF_PREFIXES.has(prefix)) {
    return {
      valid: false,
      error: "El prefijo del RIF debe ser V, E, J, G, P o C.",
    };
  }

  if (prefix === "J" || prefix === "G" || prefix === "C") {
    if (digits.length < 8 || digits.length > 9) {
      return {
        valid: false,
        error: `El RIF ${prefix} debe tener 8 o 9 dígitos numéricos.`,
      };
    }
  } else if (digits.length < 6 || digits.length > 9) {
    return {
      valid: false,
      error: `El documento ${prefix} debe tener entre 6 y 9 dígitos numéricos.`,
    };
  }

  const formattedRif =
    digits.length === 9
      ? `${prefix}-${digits.slice(0, 8)}-${digits.slice(8)}`
      : `${prefix}-${digits}`;

  return {
    valid: true,
    rif: formattedRif,
    normalizedRif: `${prefix}${digits}`,
  };
}

// Normaliza teléfonos venezolanos al formato WhatsApp (58 + 10 dígitos) sin alterar ni inventar dígitos
export function normalizeWhatsappPhone(raw: string | null | undefined): NormalizePhoneResult {
  if (raw === null || raw === undefined) {
    return { valid: true, phone: null };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, phone: null };
  }

  // Permite +, espacios, guiones y paréntesis como separadores visuales
  const stripped = trimmed.replace(/[\s\-()]/g, "");
  const withoutPlus = stripped.startsWith("+") ? stripped.slice(1) : stripped;

  if (!/^\d+$/.test(withoutPlus)) {
    return {
      valid: false,
      error: "El teléfono solo debe contener dígitos y separadores válidos (ej. 0414-1234567).",
    };
  }

  let national10 = "";

  if (withoutPlus.length === 11 && withoutPlus.startsWith("0")) {
    national10 = withoutPlus.slice(1);
  } else if (withoutPlus.length === 10) {
    national10 = withoutPlus;
  } else if (withoutPlus.length === 12 && withoutPlus.startsWith("58")) {
    national10 = withoutPlus.slice(2);
  } else if (withoutPlus.length === 13 && withoutPlus.startsWith("580")) {
    national10 = withoutPlus.slice(3);
  } else {
    return {
      valid: false,
      error:
        "El teléfono debe tener formato venezolano válido (ej. 0414-1234567, 414 1234567 o +58 414 1234567).",
    };
  }

  // Códigos de área venezolanos (móviles 4xx y fijos 2xx)
  if (!/^(2|4)\d{9}$/.test(national10)) {
    return {
      valid: false,
      error: "El código de área del teléfono debe iniciar por 04xx o 02xx.",
    };
  }

  return {
    valid: true,
    phone: `58${national10}`,
  };
}

export function formatPhoneDisplay(phone: string | null | undefined): string {
  if (!phone) return "—";
  if (/^58\d{10}$/.test(phone)) {
    return `+58 ${phone.slice(2, 5)}-${phone.slice(5)}`;
  }
  return phone;
}
