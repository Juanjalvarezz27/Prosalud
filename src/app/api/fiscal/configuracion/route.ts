import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import {
  ensureFiscalConfig,
  FiscalServiceError,
  updateFiscalConfig,
} from "@/src/lib/fiscal/service";

export async function GET() {
  const auth = await requireApiPermission("fiscal:read");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const configuracion = await ensureFiscalConfig();
    return NextResponse.json({ configuracion });
  } catch (err) {
    console.error("[GET /api/fiscal/configuracion]", err);
    return NextResponse.json(
      { error: "No se pudo cargar la configuración fiscal." },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireApiPermission("fiscal:config");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Datos de configuración inválidos." },
        { status: 400 }
      );
    }

    const configuracion = await updateFiscalConfig(body, {
      id: auth.user.id,
      name: auth.user.name,
    });
    return NextResponse.json({ configuracion });
  } catch (err) {
    if (err instanceof FiscalServiceError) {
      return NextResponse.json(
        { error: err.message, field: err.field },
        { status: err.status }
      );
    }
    console.error("[PUT /api/fiscal/configuracion]", err);
    return NextResponse.json(
      { error: "No se pudo actualizar la configuración fiscal." },
      { status: 500 }
    );
  }
}
