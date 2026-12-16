import { NextResponse, type NextRequest } from "next/server";
import {
  isPrismaUniqueConflict,
  uniqueConflictResponse,
  withApiErrorHandling,
} from "@/src/lib/api/http";
import { prisma } from "@/src/lib/prisma";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { hasPermission } from "@/src/lib/auth/permissions";
import { listProductsPaginated } from "@/src/lib/catalog/queries";
import { validateProductInput } from "@/src/lib/catalog/validation";

// Listado paginado real en servidor de productos (3.2)
export async function GET(request: NextRequest) {
  return withApiErrorHandling("products GET", async () => {
    const auth = await requireApiPermission("products:read");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const includeCosts = hasPermission(auth.user.role, "products:manage");
    const result = await listProductsPaginated(request.nextUrl.searchParams, {
      includeCosts,
    });
    return NextResponse.json(result);
  });
}

// Creación manual de producto (solo ADMIN según R12 / 3.5)
export async function POST(request: NextRequest) {
  return withApiErrorHandling("products POST", async () => {
    const auth = await requireApiPermission("products:manage");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const body = (await request.json().catch(() => null)) as {
      categoryId?: unknown;
      description?: unknown;
      priceDivisas?: unknown;
      priceReferencial?: unknown;
      priceReferencialForaneo?: unknown;
      costUsd?: unknown;
      marginDivisasPct?: unknown;
      refGapPct?: unknown;
      foraneoGapPct?: unknown;
    } | null;

    const categoryId =
      typeof body?.categoryId === "string" ? body.categoryId.trim() : "";
    if (!categoryId) {
      return NextResponse.json(
        { error: "Selecciona una categoría.", field: "categoryId" },
        { status: 400 }
      );
    }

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

    const existing = await prisma.product.findUnique({
      where: {
        categoryId_normalizedDescription: {
          categoryId,
          normalizedDescription: validated.data.normalizedDescription,
        },
      },
      select: { id: true, description: true },
    });

    if (existing) {
      return NextResponse.json(
        {
          error: `Ya existe un producto equivalente en ${category.name} ("${existing.description}").`,
          field: "description",
        },
        { status: 409 }
      );
    }

    let created;
    try {
      created = await prisma.product.create({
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
          isActive: true,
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
          `Ya existe un producto equivalente en ${category.name}.`,
          "description"
        );
      }
      throw err;
    }

    return NextResponse.json(
      {
        product: {
          id: created.id,
          description: created.description,
          categoryId: created.categoryId,
          categoryName: created.category.name,
          priceDivisas: created.priceDivisas
            ? created.priceDivisas.toFixed(2)
            : null,
          priceReferencial: created.priceReferencial
            ? created.priceReferencial.toFixed(2)
            : null,
          priceReferencialForaneo: created.priceReferencialForaneo
            ? created.priceReferencialForaneo.toFixed(2)
            : null,
          costUsd: created.costUsd ? created.costUsd.toFixed(2) : null,
          marginDivisasPct: created.marginDivisasPct
            ? created.marginDivisasPct.toFixed(2)
            : null,
          refGapPct: created.refGapPct ? created.refGapPct.toFixed(2) : null,
          foraneoGapPct: created.foraneoGapPct
            ? created.foraneoGapPct.toFixed(2)
            : null,
          priceStatus: created.priceStatus,
          isActive: created.isActive,
          updatedAt: created.updatedAt.toISOString(),
        },
      },
      { status: 201 }
    );
  });
}
