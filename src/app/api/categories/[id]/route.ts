import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { recordAudit } from "@/src/lib/audit/logger";
import { validateCategoryInput } from "@/src/lib/catalog/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

// Edición o activación/desactivación de categoría (solo ADMIN según R12 / 3.4)
export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireApiPermission("products:manage");
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await context.params;
  const target = await prisma.category.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      normalizedName: true,
      isActive: true,
    },
  });

  if (!target) {
    return NextResponse.json(
      { error: "Categoría no encontrada." },
      { status: 404 }
    );
  }

  const body = (await request.json().catch(() => null)) as {
    action?: unknown;
    name?: unknown;
    isActive?: unknown;
  } | null;

  const action = typeof body?.action === "string" ? body.action : "rename";

  if (action === "toggle_status") {
    if (typeof body?.isActive !== "boolean") {
      return NextResponse.json({ error: "Estado inválido." }, { status: 400 });
    }

    const nextActive = body.isActive;
    const updated = await prisma.$transaction(async (tx) => {
      const category = await tx.category.update({
        where: { id },
        data: { isActive: nextActive },
        select: {
          id: true,
          name: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
          _count: { select: { products: true } },
        },
      });

      await recordAudit({
        tx,
        actor: auth.user,
        action: nextActive ? "CATEGORY_REACTIVATED" : "CATEGORY_DEACTIVATED",
        entity: "Category",
        entityId: category.id,
        detail: `${nextActive ? "Reactivó" : "Desactivó"} la categoría "${category.name}".`,
      });

      return category;
    });

    return NextResponse.json({
      category: {
        id: updated.id,
        name: updated.name,
        isActive: updated.isActive,
        productCount: updated._count.products,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  }

  const validated = validateCategoryInput({ name: body?.name });
  if (!validated.ok) {
    return NextResponse.json(
      { error: validated.error, field: "name" },
      { status: 400 }
    );
  }

  if (validated.data.normalizedName !== target.normalizedName) {
    const duplicate = await prisma.category.findUnique({
      where: { normalizedName: validated.data.normalizedName },
      select: { id: true, name: true },
    });
    if (duplicate && duplicate.id !== id) {
      return NextResponse.json(
        {
          error: `Ya existe otra categoría equivalente ("${duplicate.name}").`,
          field: "name",
        },
        { status: 409 }
      );
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const category = await tx.category.update({
      where: { id },
      data: {
        name: validated.data.name,
        normalizedName: validated.data.normalizedName,
      },
      select: {
        id: true,
        name: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { products: true } },
      },
    });

    if (category.name !== target.name) {
      await recordAudit({
        tx,
        actor: auth.user,
        action: "CATEGORY_UPDATED",
        entity: "Category",
        entityId: category.id,
        detail: `Renombró la categoría "${target.name}" a "${category.name}".`,
      });
    }

    return category;
  });

  return NextResponse.json({
    category: {
      id: updated.id,
      name: updated.name,
      isActive: updated.isActive,
      productCount: updated._count.products,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    },
  });
}
