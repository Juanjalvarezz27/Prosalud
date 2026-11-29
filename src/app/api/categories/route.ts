import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { recordAudit } from "@/src/lib/audit/logger";
import { listCategoriesWithCounts } from "@/src/lib/catalog/queries";
import { validateCategoryInput } from "@/src/lib/catalog/validation";

// Listado de categorías (lectura para admin y trabajador)
export async function GET() {
  const auth = await requireApiPermission("products:read");
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const items = await listCategoriesWithCounts();
  return NextResponse.json({ items });
}

// Creación de categoría (solo ADMIN según R12 / 3.4)
export async function POST(request: NextRequest) {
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

  const created = await prisma.$transaction(async (tx) => {
    const category = await tx.category.create({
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

    await recordAudit({
      tx,
      actor: auth.user,
      action: "CATEGORY_CREATED",
      entity: "Category",
      entityId: category.id,
      detail: `Creó la categoría "${category.name}".`,
    });

    return category;
  });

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
}
