import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { listAuditLogsPaginated } from "@/src/lib/audit/queries";

// Listado paginado de auditoría en servidor (solo ADMIN según R12)
export async function GET(request: NextRequest) {
  const auth = await requireApiPermission("audit:read");
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const result = await listAuditLogsPaginated(request.nextUrl.searchParams);
  return NextResponse.json(result);
}
