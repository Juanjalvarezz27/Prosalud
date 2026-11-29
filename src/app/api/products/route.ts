import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { listProductsPaginated } from "@/src/lib/catalog/queries";

// Listado paginado real en servidor de productos (3.2)
export async function GET(request: NextRequest) {
  const auth = await requireApiPermission("products:read");
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const result = await listProductsPaginated(request.nextUrl.searchParams);
  return NextResponse.json(result);
}
