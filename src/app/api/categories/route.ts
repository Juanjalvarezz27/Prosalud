import { NextResponse, type NextRequest } from "next/server";
import {
  isPrismaUniqueConflict,
  uniqueConflictResponse,
  withApiErrorHandling,
} from "@/src/lib/api/http";
import { prisma } from "@/src/lib/prisma";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { listCategoriesWithCounts } from "@/src/lib/catalog/queries";
import { validateCategoryInput } from "@/src/lib/catalog/validation";

// Listado de categorías (lectura para admin y trabajador)
export async function GET() {
  return withApiErrorHandling("categories GET", async () => {
    const auth = await requireApiPermission("products:read");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const items = await listCategoriesWithCounts();
    return NextResponse.json({ items });
  });
}

// Creación de categoría (solo ADMIN según R12 / 3.4)
export async function POST(request: NextRequest) {
  return withApiErrorHandling("categories POST", async () => {
    const auth = await requireApiPermission("products:manage");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const body = (await request.json().catch(() => null)) as {
      name?: unknown;
    } | null;

    const validated = validateCategoryInput({ name: body?.name });
    if (!validated.ok) {
      return NextResponse.json(
        { error: validated.error, field: "name" },
        { status: 400 }
      );
    }

    const existing = await prisma.category.findUnique({
      where: { normalizedName: validated.data.normalizedName },
      select: { id: true, name: true },
    });

    if (existing) {
      return NextResponse.json(
        {
          error: `Ya existe una categoría equivalente ("${existing.name}").`,
          field: "name",
        },
        { status: 409 }
      );
    }

    let created;
    try {
      created = await prisma.category.create({
        data: {
          name: validated.data.name,
          normalizedName: validated.data.normalizedName,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    } catch (err) {
      if (isPrismaUniqueConflict(err)) {
        return uniqueConflictResponse("Ya existe una categoría equivalente.", "name");
      }
      throw err;
    }

    return NextResponse.json(
      {
        category: {
          ...created,
          productCount: 0,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        },
      },
      { status: 201 }
    );
  });
}
