import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import {
  emitFiscalDocument,
  FiscalServiceError,
  listFiscalDocuments,
} from "@/src/lib/fiscal/service";
import type {
  EstadoDocumentoFiscal,
  TipoDocumentoFiscal,
} from "@/src/lib/fiscal/types";

export async function GET(request: NextRequest) {
  const auth = await requireApiPermission("fiscal:read");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const sp = request.nextUrl.searchParams;
    const page = Number(sp.get("page") ?? "1") || 1;
    const pageSize = Number(sp.get("pageSize") ?? "20") || 20;
    const search = sp.get("search") ?? undefined;
    const tipoRaw = sp.get("tipoDocumento") ?? "ALL";
    const estadoRaw = sp.get("estado") ?? "ALL";
    const from = sp.get("from") ?? undefined;
    const to = sp.get("to") ?? undefined;
    const year = sp.get("year") ? Number(sp.get("year")) : undefined;
    const month = sp.get("month") ? Number(sp.get("month")) : undefined;

    const tipoDocumento = (
      tipoRaw === "FACTURA" ||
      tipoRaw === "NOTA_CREDITO" ||
      tipoRaw === "NOTA_DEBITO"
        ? tipoRaw
        : "ALL"
    ) as TipoDocumentoFiscal | "ALL";

    const estado = (
      estadoRaw === "EMITIDA" || estadoRaw === "ANULADA" ? estadoRaw : "ALL"
    ) as EstadoDocumentoFiscal | "ALL";

    const data = await listFiscalDocuments({
      page,
      pageSize,
      search,
      tipoDocumento,
      estado,
      from,
      to,
      year,
      month,
    });

    return NextResponse.json(data);
  } catch (err) {
    if (err instanceof FiscalServiceError) {
      return NextResponse.json({ error: err.message, field: err.field }, { status: err.status });
    }
    console.error("[GET /api/fiscal/documentos]", err);
    return NextResponse.json(
      { error: "No se pudo consultar el historial de documentos fiscales." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireApiPermission("fiscal:create");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Cuerpo de solicitud JSON inválido." },
        { status: 400 }
      );
    }

    const created = await emitFiscalDocument(body, {
      id: auth.user.id,
      name: auth.user.name,
      role: auth.user.role,
    });

    return NextResponse.json({ documento: created }, { status: 201 });
  } catch (err) {
    if (err instanceof FiscalServiceError) {
      return NextResponse.json(
        { error: err.message, field: err.field },
        { status: err.status }
      );
    }
    console.error("[POST /api/fiscal/documentos]", err);
    return NextResponse.json(
      { error: "No se pudo emitir el documento fiscal." },
      { status: 500 }
    );
  }
}
