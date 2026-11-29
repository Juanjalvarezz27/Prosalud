export const MIN_PASSWORD_LENGTH = 8;
export const USER_NAME_MIN = 2;
export const USER_NAME_MAX = 100;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return normalized.length > 0 && normalized.length <= 150 && EMAIL_REGEX.test(normalized);
}

export type ValidUserRole = "ADMIN" | "TRABAJADOR";

export interface ValidationFailure {
  ok: false;
  field: string;
  error: string;
}

export interface CreateUserInput {
  name: string;
  email: string;
  role: ValidUserRole;
  password: string;
}

export interface UpdateUserInput {
  name: string;
  email: string;
  role: ValidUserRole;
}

export function validateUserProfile(raw: {
  name?: unknown;
  email?: unknown;
  role?: unknown;
}): { ok: true; data: UpdateUserInput } | ValidationFailure {
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  const email = typeof raw.email === "string" ? raw.email.trim().toLowerCase() : "";
  const role = raw.role;

  if (name.length < USER_NAME_MIN || name.length > USER_NAME_MAX) {
    return {
      ok: false,
      field: "name",
      error: `El nombre debe tener entre ${USER_NAME_MIN} y ${USER_NAME_MAX} caracteres.`,
    };
  }

  if (!email || !EMAIL_REGEX.test(email) || email.length > 150) {
    return {
      ok: false,
      field: "email",
      error: "Ingresa un correo electrónico válido (máximo 150 caracteres).",
    };
  }

  if (role !== "ADMIN" && role !== "TRABAJADOR") {
    return {
      ok: false,
      field: "role",
      error: "Selecciona un rol válido (Administrador o Trabajador).",
    };
  }

  return {
    ok: true,
    data: { name, email, role },
  };
}

export function validatePasswordInput(
  rawPassword: unknown,
  fieldName = "password"
): { ok: true; password: string } | ValidationFailure {
  const password = typeof rawPassword === "string" ? rawPassword : "";
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      field: fieldName,
      error: `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`,
    };
  }
  return { ok: true, password };
}

export function validateCreateUser(raw: {
  name?: unknown;
  email?: unknown;
  role?: unknown;
  password?: unknown;
}): { ok: true; data: CreateUserInput } | ValidationFailure {
  const profile = validateUserProfile(raw);
  if (!profile.ok) return profile;

  const pass = validatePasswordInput(raw.password, "password");
  if (!pass.ok) return pass;

  return {
    ok: true,
    data: {
      ...profile.data,
      password: pass.password,
    },
  };
}
