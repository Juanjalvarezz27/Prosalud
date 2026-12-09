import { NextResponse, type NextRequest } from "next/server";
import { sanitizeNextPath, SESSION_COOKIE_NAME } from "@/src/lib/auth/session";

const PUBLIC_PATHS = ["/login"];
const PUBLIC_PREFIXES = ["/doc/"];
const PUBLIC_API_PREFIXES = [
  "/api/auth/login",
  "/api/auth/logout",
  "/api/public/",
  "/api/company/logo",
];
const MUTATING_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

function isPublicAsset(pathname: string): boolean {
  if (pathname.startsWith("/api/")) return false;
  return (
    pathname.startsWith("/_next") ||
    pathname === "/favicon.ico" ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/sw.js" ||
    /\.(?:png|jpg|jpeg|svg|webp|ico|css|js|woff2?)$/i.test(pathname)
  );
}

function isSameOriginMutation(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

// Protección optimista de rutas en Next.js 16 (la verificación real corre en servidor/DB)
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (isPublicAsset(pathname)) {
    return NextResponse.next();
  }

  // Defensa en profundidad CSRF: valida Origin contra Host en mutaciones /api/*
  if (pathname.startsWith("/api/") && MUTATING_METHODS.has(request.method)) {
    if (!isSameOriginMutation(request)) {
      return NextResponse.json(
        { error: "Origen de solicitud no permitido." },
        { status: 403 }
      );
    }
  }

  if (PUBLIC_API_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return NextResponse.next();
  }

  const hasSessionCookie = Boolean(
    request.cookies.get(SESSION_COOKIE_NAME)?.value
  );

  if (
    PUBLIC_PATHS.includes(pathname) ||
    PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  ) {
    return NextResponse.next();
  }

  if (!hasSessionCookie) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "No autorizado. Inicia sesión para continuar." },
        { status: 401 }
      );
    }

    const loginUrl = new URL("/login", request.url);
    const safeNext = sanitizeNextPath(`${pathname}${search}`);
    if (safeNext !== "/") {
      loginUrl.searchParams.set("next", safeNext);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|icon\\.png|manifest\\.webmanifest|sw\\.js|.*\\.(?:png|jpg|jpeg|svg|webp|ico|css|js|woff2?)$).*)",
  ],
};
