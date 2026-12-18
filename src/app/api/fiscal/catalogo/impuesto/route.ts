import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { isValidTipoImpuesto } from "@/src/lib/fiscal/validation";
import { prisma } from "@/src/lib/prisma";

// Lista paginada de productos y categorías para gestionar clasificación IVA sin alterar /productos
export async function GET(request: NextRequest) {
  const auth = await requireApiPermission("fiscal:read");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const sp = request.nextUrl.searchParams;
    const page = Math.max(1, Number(sp.get("page") ?? "1") || 1);
    const pageSize = Math.min(50, Math.max(1, Number(sp.get("pageSize") ?? "20") || 20));
    const q = (sp.get("q") ?? "").trim();
    const categoryId = (sp.get("categoryId") ?? "").trim();
    const tipoImpuesto = sp.get("tipoImpuesto") ?? "ALL";

    const where: {
      isActive: boolean;
      categoryId?: string;
      tipoImpuesto?: "GRAVADO_16" | "REDUCIDO_8" | "EXENTO";
      OR?: Array<Record<string, unknown>>;
    } = { isActive: true };

    if (categoryId) where.categoryId = categoryId;
    if (isValidTipoImpuesto(tipoImpuesto)) where.tipoImpuesto = tipoImpuesto;
    if (q) {
      where.OR = [
        { description: { contains: q, mode: "insensitive" } },
        { category: { name: { contains: q, mode: "insensitive" } } },
      ];
    }

    const [total, rows, categories] = await Promise.all([
      prisma.product.count({ where }),
      prisma.product.findMany({
        where,
        orderBy: [{ category: { name: "asc" } }, { description: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          description: true,
          tipoImpuesto: true,
          priceReferencial: true,
          category: { select: { id: true, name: true } },
        },
      }),
      prisma.category.findMany({
        where: { isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
    ]);

    return NextResponse.json({
      items: rows.map((p) => ({
        id: p.id,
        description: p.description,
        tipoImpuesto: p.tipoImpuesto,
        priceReferencial: p.priceReferencial?.toString() ?? null,
        categoryId: p.category.id,
        categoryName: p.category.name,
      })),
      categories,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    });
  } catch (err) {
    console.error("[GET /api/fiscal/catalogo/impuesto]", err);
    return NextResponse.json(
      { error: "No se pudo consultar la clasificación tributaria del catálogo." },
      { status: 500 }
    );
  }
}

// Actualiza tipoImpuesto de un producto o en lote por categoría (solo ADMIN)
export async function PATCH(request: NextRequest) {
  const auth = await requireApiPermission("fiscal:config");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = (await request.json().catch(() => null)) as {
      productId?: unknown;
      categoryId?: unknown;
      tipoImpuesto?: unknown;
    } | null;

    if (!body || !isValidTipoImpuesto(body.tipoImpuesto)) {
      return NextResponse.json(
        { error: "Tipo de impuesto inválido (GRAVADO_16, REDUCIDO_8 o EXENTO)." },
        { status: 400 }
      );
    }

    const tipoImpuesto = body.tipoImpuesto;

    if (typeof body.productId === "string" && body.productId.trim()) {
      const updated = await prisma.product.update({
        where: { id: body.productId.trim() },
        data: { tipoImpuesto },
        select: { id: true, description: true, tipoImpuesto: true },
      });

      await prisma.auditoriaFiscal.create({
        data: {
          facturaId: null,
          accion: "CAMBIO_CONFIG",
          usuarioNombre: auth.user.name,
          detalleJson: {
            cambio: "PRODUCTO_IMPUESTO",
            productId: updated.id,
            tipoImpuesto,
          },
        },
      });

      return NextResponse.json({ updatedCount: 1, product: updated });
    }

    if (typeof body.categoryId === "string" && body.categoryId.trim()) {
      const result = await prisma.product.updateMany({
        where: { categoryId: body.categoryId.trim(), isActive: true },
        data: { tipoImpuesto },
      });

      await prisma.auditoriaFiscal.create({
        data: {
          facturaId: null,
          accion: "CAMBIO_CONFIG",
          usuarioNombre: auth.user.name,
          detalleJson: {
            cambio: "CATEGORIA_IMPUESTO_MASIVO",
            categoryId: body.categoryId.trim(),
            tipoImpuesto,
            updatedCount: result.count,
          },
        },
      });

      return NextResponse.json({ updatedCount: result.count });
    }

    return NextResponse.json(
      { error: "Debes indicar productId o categoryId para actualizar." },
      { status: 400 }
    );
  } catch (err) {
    console.error("[PATCH /api/fiscal/catalogo/impuesto]", err);
    return NextResponse.json(
      { error: "No se pudo actualizar la clasificación tributaria." },
      { status: 500 }
    );
  }
}
