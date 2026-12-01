import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { listQuotes } from "@/src/lib/quotes/queries";
import { createQuote, type QuoteMutationPayload } from "@/src/lib/quotes/service";

// Listado paginado real en servidor de cotizaciones con filtros y vigencia (5.2 / R12)
export async function GET(request: NextRequest) {
  const auth = await requireApiPermission("quotes:read");
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const result = await listQuotes(request.nextUrl.searchParams);
  return NextResponse.json(result);
}

// Creación de cotización con snapshots de precios/tasa y correlativo atómico (5.1 / 5.7)
export async function POST(request: NextRequest) {
  const auth = await requireApiPermission("quotes:create_edit");
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const body = (await request.json().catch(() => null)) as QuoteMutationPayload | null;
  if (!body) {
    return NextResponse.json(
      { error: "Cuerpo de solicitud inválido." },
      { status: 400 }
    );
  }

  const result = await createQuote(body, {
    id: auth.user.id,
    name: auth.user.name,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ quote: result.data }, { status: 201 });
}
