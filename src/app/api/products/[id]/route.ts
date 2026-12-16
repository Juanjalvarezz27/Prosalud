import { NextResponse, type NextRequest } from "next/server";
import {
  isPrismaUniqueConflict,
  uniqueConflictResponse,
  withApiErrorHandling,
} from "@/src/lib/api/http";
import { prisma } from "@/src/lib/prisma";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { hasPermission } from "@/src/lib/auth/permissions";
import { hasProductDocuments } from "@/src/lib/catalog/deletion";
import { computeProductPriceSummary } from "@/src/lib/catalog/pricing";
import { getProductDetailById } from "@/src/lib/catalog/queries";
import { validateProductInput } from "@/src/lib/catalog/validation";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";

interface RouteContext {
  params: Promise<{ id: string }>;
}

// Detalle de producto con ambos precios y equivalente en Bs a tasa vigente (3.3)
export async function GET(_request: NextRequest, context: RouteContext) {
  return withApiErrorHandling("products/[id] GET", async () => {
    const auth = await requireApiPermission("products:read");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const { id } = await context.params;
    const includeCosts = hasPermission(auth.user.role, "products:manage");
    const [product, bcv] = await Promise.all([
      getProductDetailById(id, { includeCosts }),
      getBcvIndicatorData(false),
    ]);

    if (!product) {
      return NextResponse.json(
        { error: "Producto no encontrado." },
        { status: 404 }
      );
    }

    const pricing = computeProductPriceSummary({
      priceDivisas: product.priceDivisas,
      priceReferencial: product.priceReferencial,
      priceReferencialForaneo: product.priceReferencialForaneo,
      bcvRateValue: bcv.value,
    });

    return NextResponse.json({
      product,
      pricing,
      bcvRate: {
        value: bcv.value,
        formattedValue: bcv.formattedValue,
        effectiveDate: bcv.effectiveDate,
        isOutdated: bcv.isOutdated,
      },
    });
  });
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  return withApiErrorHandling("products/[id] DELETE", async () => {
    const auth = await requireApiPermission("products:manage");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const { id } = await context.params;
    let result: { status: "not_found" | "in_use" | "deleted" };
    try {
      result = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${id} FOR UPDATE`;

        const product = await tx.product.findUnique({
          where: { id },
          select: {
            id: true,
            _count: {
              select: {
                quoteItems: true,
                deliveryNoteItems: true,
              },
            },
          },
        });

        if (!product) {
          return { status: "not_found" as const };
        }

        if (hasProductDocuments(product._count)) {
          return { status: "in_use" as const };
        }

        await tx.product.delete({ where: { id } });

        return { status: "deleted" as const };
      });
    } catch (err) {
      if (
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        (err as { code?: unknown }).code === "P2003"
      ) {
        result = { status: "in_use" };
      } else {
        throw err;
      }
    }

    if (result.status === "not_found") {
      return NextResponse.json(
        { error: "Producto no encontrado." },
        { status: 404 }
      );
    }

    if (result.status === "in_use") {
      return NextResponse.json(
        {
          error:
            "No se puede eliminar un producto incluido en cotizaciones o notas de entrega.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ success: true });
  });
}

// Edición o activación/desactivación de producto (solo ADMIN, 3.5)
export async function PATCH(request: NextRequest, context: RouteContext) {
  return withApiErrorHandling("products/[id] PATCH", async () => {
    const auth = await requireApiPermission("products:manage");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const { id } = await context.params;
    const target = await prisma.product.findUnique({
      where: { id },
      select: {
        id: true,
        categoryId: true,
        category: { select: { name: true } },
        description: true,
        normalizedDescription: true,
        isActive: true,
      },
    });

    if (!target) {
      return NextResponse.json(
        { error: "Producto no encontrado." },
        { status: 404 }
      );
    }

    const body = (await request.json().catch(() => null)) as {
      action?: unknown;
      categoryId?: unknown;
      description?: unknown;
      priceDivisas?: unknown;
      priceReferencial?: unknown;
      priceReferencialForaneo?: unknown;
      costUsd?: unknown;
      marginDivisasPct?: unknown;
      refGapPct?: unknown;
      foraneoGapPct?: unknown;
      isActive?: unknown;
    } | null;

    const action = typeof body?.action === "string" ? body.action : "update";

    if (action === "toggle_status") {
      if (typeof body?.isActive !== "boolean") {
        return NextResponse.json({ error: "Estado inválido." }, { status: 400 });
      }

      const nextActive = body.isActive;
      const updated = await prisma.product.update({
        where: { id },
        data: { isActive: nextActive },
        select: {
          id: true,
          description: true,
          categoryId: true,
          category: { select: { name: true } },
          priceDivisas: true,
          priceReferencial: true,
          priceReferencialForaneo: true,
          priceStatus: true,
          isActive: true,
          updatedAt: true,
        },
      });

      return NextResponse.json({
        product: {
          id: updated.id,
          description: updated.description,
          categoryId: updated.categoryId,
          categoryName: updated.category.name,
          priceDivisas: updated.priceDivisas
            ? updated.priceDivisas.toFixed(2)
            : null,
          priceReferencial: updated.priceReferencial
            ? updated.priceReferencial.toFixed(2)
            : null,
          priceReferencialForaneo: updated.priceReferencialForaneo
            ? updated.priceReferencialForaneo.toFixed(2)
            : null,
          priceStatus: updated.priceStatus,
          isActive: updated.isActive,
          updatedAt: updated.updatedAt.toISOString(),
        },
      });
    }

    const categoryId =
      typeof body?.categoryId === "string" && body.categoryId.trim()
        ? body.categoryId.trim()
        : target.categoryId;

    const validated = validateProductInput({
      description: body?.description,
      priceDivisas: body?.priceDivisas,
      priceReferencial: body?.priceReferencial,
      priceReferencialForaneo: body?.priceReferencialForaneo,
      costUsd: body?.costUsd,
      marginDivisasPct: body?.marginDivisasPct,
      refGapPct: body?.refGapPct,
      foraneoGapPct: body?.foraneoGapPct,
    });

    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const category = await prisma.category.findUnique({
      where: { id: categoryId },
      select: { id: true, name: true },
    });

    if (!category) {
      return NextResponse.json(
        { error: "La categoría seleccionada no existe.", field: "categoryId" },
        { status: 404 }
      );
    }

    if (
      categoryId !== target.categoryId ||
      validated.data.normalizedDescription !== target.normalizedDescription
    ) {
      const duplicate = await prisma.product.findUnique({
        where: {
          categoryId_normalizedDescription: {
            categoryId,
            normalizedDescription: validated.data.normalizedDescription,
          },
        },
        select: { id: true, description: true },
      });

      if (duplicate && duplicate.id !== id) {
        return NextResponse.json(
          {
            error: `Ya existe otro producto equivalente en ${category.name} ("${duplicate.description}").`,
            field: "description",
          },
          { status: 409 }
        );
      }
    }

    let updated;
    try {
      updated = await prisma.product.update({
        where: { id },
        data: {
          categoryId,
          description: validated.data.description,
          normalizedDescription: validated.data.normalizedDescription,
          priceDivisas: validated.data.priceDivisas,
          priceReferencial: validated.data.priceReferencial,
          priceReferencialForaneo: validated.data.priceReferencialForaneo,
          costUsd: validated.data.costUsd,
          marginDivisasPct: validated.data.marginDivisasPct,
          refGapPct: validated.data.refGapPct,
          foraneoGapPct: validated.data.foraneoGapPct,
          priceStatus: validated.data.priceStatus,
        },
        select: {
          id: true,
          description: true,
          categoryId: true,
          category: { select: { name: true } },
          priceDivisas: true,
          priceReferencial: true,
          priceReferencialForaneo: true,
          costUsd: true,
          marginDivisasPct: true,
          refGapPct: true,
          foraneoGapPct: true,
          priceStatus: true,
          isActive: true,
          updatedAt: true,
        },
      });
    } catch (err) {
      if (isPrismaUniqueConflict(err)) {
        return uniqueConflictResponse(
          `Ya existe otro producto equivalente en ${category.name}.`,
          "description"
        );
      }
      throw err;
    }

    return NextResponse.json({
      product: {
        id: updated.id,
        description: updated.description,
        categoryId: updated.categoryId,
        categoryName: updated.category.name,
        priceDivisas: updated.priceDivisas
          ? updated.priceDivisas.toFixed(2)
          : null,
        priceReferencial: updated.priceReferencial
          ? updated.priceReferencial.toFixed(2)
          : null,
        priceReferencialForaneo: updated.priceReferencialForaneo
          ? updated.priceReferencialForaneo.toFixed(2)
          : null,
        costUsd: updated.costUsd ? updated.costUsd.toFixed(2) : null,
        marginDivisasPct: updated.marginDivisasPct
          ? updated.marginDivisasPct.toFixed(2)
          : null,
        refGapPct: updated.refGapPct ? updated.refGapPct.toFixed(2) : null,
        foraneoGapPct: updated.foraneoGapPct
          ? updated.foraneoGapPct.toFixed(2)
          : null,
        priceStatus: updated.priceStatus,
        isActive: updated.isActive,
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  });
}
