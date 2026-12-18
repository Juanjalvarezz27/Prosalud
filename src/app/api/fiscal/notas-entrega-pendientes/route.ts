import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { listPendingDeliveryNotesForFiscal } from "@/src/lib/fiscal/service";

export async function GET(request: NextRequest) {
  const auth = await requireApiPermission("fiscal:read");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const sp = request.nextUrl.searchParams;
    const search = sp.get("search") ?? "";
    const limit = Number(sp.get("limit") ?? "30") || 30;
    const date = sp.get("date") ?? undefined;
    const notes = await listPendingDeliveryNotesForFiscal(search, limit, date);
    return NextResponse.json({ notes });
  } catch (err) {
    console.error("[GET /api/fiscal/notas-entrega-pendientes]", err);
    return NextResponse.json(
      { error: "No se pudieron consultar las notas de entrega pendientes." },
      { status: 500 }
    );
  }
}
