import { NextResponse } from "next/server";
import { readJsonObject } from "@/src/lib/api/http";
import { prisma } from "@/src/lib/prisma";
import {
  clearLoginFailuresDb,
  checkLoginRateLimitDb,
  extractClientIp,
  recordLoginFailureDb,
} from "@/src/lib/auth/login-rate-limit";
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  verifyPassword,
} from "@/src/lib/auth/password";
import { setSessionCookie } from "@/src/lib/auth/cookies";
import { sanitizeNextPath, signSessionToken } from "@/src/lib/auth/session";
import { isValidEmail } from "@/src/lib/users/validation";

// Hash dummy válido de 64 bytes hex para igualar tiempos de scrypt cuando el correo no existe
const DUMMY_SCRYPT_HASH =
  "00000000000000000000000000000000:" + "00".repeat(64);

export async function POST(request: Request) {
  try {
    const body = await readJsonObject(request);
    if (!body) {
      return NextResponse.json(
        { error: "Cuerpo de solicitud inválido." },
        { status: 400 }
      );
    }

    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const nextPath = sanitizeNextPath(
      typeof body.next === "string" ? body.next : null
    );

    if (!isValidEmail(email)) {
      return NextResponse.json(
        {
          error: "Correo electrónico inválido. Ingresa un correo con formato válido.",
          field: "email",
        },
        { status: 400 }
      );
    }

    if (
      password.length < MIN_PASSWORD_LENGTH ||
      password.length > MAX_PASSWORD_LENGTH
    ) {
      return NextResponse.json(
        {
          error: `Contraseña inválida. Debe tener entre ${MIN_PASSWORD_LENGTH} y ${MAX_PASSWORD_LENGTH} caracteres.`,
          field: "password",
        },
        { status: 400 }
      );
    }

    const clientIp = extractClientIp(request);
    const limit = await checkLoginRateLimitDb(clientIp, email);
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error:
            "Demasiados intentos fallidos. Espera unos minutos antes de volver a intentar.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfterSeconds) },
        }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        passwordHash: true,
        role: true,
        isActive: true,
        tokenVersion: true,
      },
    });

    const passwordValid = verifyPassword(
      password,
      user?.passwordHash ?? DUMMY_SCRYPT_HASH
    );

    if (!user || !passwordValid) {
      await recordLoginFailureDb(clientIp, email);
      return NextResponse.json(
        { error: "Credenciales inválidas. Verifica tu correo y contraseña." },
        { status: 401 }
      );
    }

    if (!user.isActive) {
      return NextResponse.json(
        {
          error: "Tu acceso está desactivado. Comunícate con la administración.",
        },
        { status: 403 }
      );
    }

    await clearLoginFailuresDb(clientIp, email);

    const token = signSessionToken({
      userId: user.id,
      role: user.role,
      tokenVersion: user.tokenVersion,
    });

    await setSessionCookie(token);

    return NextResponse.json({
      ok: true,
      redirectTo: nextPath,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "No pudimos iniciar sesión en este momento. Intenta de nuevo." },
      { status: 500 }
    );
  }
}
