import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { prisma } from "@/src/lib/prisma";

// Buscador de clientes y productos (solo precio referencial + tipoImpuesto) para emisión fiscal
export async function GET(request: NextRequest) {
  const auth = await requireApiPermission("fiscal:read");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const sp = request.nextUrl.searchParams;
    const tipo = sp.get("tipo") ?? "productos";
    const q = (sp.get("q") ?? "").trim();

    if (tipo === "clientes") {
      const clients = await prisma.client.findMany({
        where: {
          isActive: true,
          ...(q
            ? {
                OR: [
                  { name: { contains: q, mode: "insensitive" } },
                  { rif: { contains: q, mode: "insensitive" } },
                  { phone: { contains: q, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        orderBy: { name: "asc" },
        take: 25,
        select: {
          id: true,
          name: true,
          rif: true,
          address: true,
          domicilioFiscal: true,
          phone: true,
        },
      });
      return NextResponse.json({ clients });
    }

    const products = await prisma.product.findMany({
      where: {
        isActive: true,
        priceReferencial: { not: null, gt: 0 },
        ...(q
          ? {
              OR: [
                { description: { contains: q, mode: "insensitive" } },
                { category: { name: { contains: q, mode: "insensitive" } } },
              ],
            }
          : {}),
      },
      orderBy: { description: "asc" },
      take: 25,
      select: {
        id: true,
        description: true,
        priceReferencial: true,
        tipoImpuesto: true,
        category: { select: { name: true } },
      },
    });

    return NextResponse.json({
      products: products.map((p) => ({
        id: p.id,
        description: p.description,
        categoryName: p.category.name,
        priceReferencial: p.priceReferencial?.toString() ?? "0.00",
        tipoImpuesto: p.tipoImpuesto,
      })),
    });
  } catch (err) {
    console.error("[GET /api/fiscal/catalogo]", err);
    return NextResponse.json(
      { error: "No se pudo consultar el catálogo para facturación." },
      { status: 500 }
    );
  }
}
