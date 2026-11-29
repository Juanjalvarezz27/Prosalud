import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { recordAudit } from "@/src/lib/audit/logger";
import {
  buildPriceAuditDetail,
  compareProductPrices,
} from "@/src/lib/catalog/price-diff";
import { computeProductPriceSummary } from "@/src/lib/catalog/pricing";
import { getProductDetailById } from "@/src/lib/catalog/queries";
import { validateProductInput } from "@/src/lib/catalog/validation";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";
import { hasProductHistory } from "@/src/lib/catalog/deletion";

interface RouteContext {
  params: Promise<{ id: string }>;
}

// Detalle de producto con ambos precios y equivalente en Bs a tasa vigente (3.3)
export async function GET(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiPermission("products:read");
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await context.params;
  const [product, bcv] = await Promise.all([
    getProductDetailById(id),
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
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiPermission("products:manage");
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await context.params;
  const result = await prisma.$transaction(async (tx) => {
    const product = await tx.product.findUnique({
      where: { id },
      select: { id: true, description: true },
    });

    if (!product) {
      return { status: "not_found" as const };
    }

    const auditEntries = await tx.auditLog.findMany({
      where: { entity: "Product", entityId: id },
      select: { action: true },
    });

    if (hasProductHistory(auditEntries.map((entry) => entry.action))) {
      return { status: "has_history" as const };
    }

    await tx.product.delete({ where: { id } });
    await recordAudit({
      tx,
      actor: auth.user,
      action: "PRODUCT_DELETED",
      entity: "Product",
      entityId: id,
      detail: `Eliminó el producto "${product.description}".`,
    });

    return { status: "deleted" as const };
  });

  if (result.status === "not_found") {
    return NextResponse.json(
      { error: "Producto no encontrado." },
      { status: 404 }
    );
  }

  if (result.status === "has_history") {
    return NextResponse.json(
      { error: "No se puede eliminar un producto con historial registrado." },
      { status: 409 }
    );
  }

  return NextResponse.json({ success: true });
}

// Edición o activación/desactivación de producto con auditoría de precios (solo ADMIN, 3.5 / R14)
export async function PATCH(request: NextRequest, context: RouteContext) {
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
      priceDivisas: true,
      priceReferencial: true,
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
    isActive?: unknown;
  } | null;

  const action = typeof body?.action === "string" ? body.action : "update";

  if (action === "toggle_status") {
    if (typeof body?.isActive !== "boolean") {
      return NextResponse.json({ error: "Estado inválido." }, { status: 400 });
    }

    const nextActive = body.isActive;
    const updated = await prisma.$transaction(async (tx) => {
      const product = await tx.product.update({
        where: { id },
        data: { isActive: nextActive },
        select: {
          id: true,
          description: true,
          categoryId: true,
          category: { select: { name: true } },
          priceDivisas: true,
          priceReferencial: true,
          priceStatus: true,
          isActive: true,
          updatedAt: true,
        },
      });

      await recordAudit({
        tx,
        actor: auth.user,
        action: nextActive ? "PRODUCT_REACTIVATED" : "PRODUCT_DEACTIVATED",
        entity: "Product",
        entityId: product.id,
        detail: `${nextActive ? "Reactivó" : "Desactivó"} el producto "${product.description}".`,
      });

      return product;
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

  const priceDiff = compareProductPrices({
    previousDivisas: target.priceDivisas ? target.priceDivisas.toFixed(2) : null,
    nextDivisas: validated.data.priceDivisas,
    previousReferencial: target.priceReferencial
      ? target.priceReferencial.toFixed(2)
      : null,
    nextReferencial: validated.data.priceReferencial,
  });

  const infoChanged =
    categoryId !== target.categoryId ||
    validated.data.description !== target.description;

  const updated = await prisma.$transaction(async (tx) => {
    const product = await tx.product.update({
      where: { id },
      data: {
        categoryId,
        description: validated.data.description,
        normalizedDescription: validated.data.normalizedDescription,
        priceDivisas: validated.data.priceDivisas,
        priceReferencial: validated.data.priceReferencial,
        priceStatus: validated.data.priceStatus,
      },
      select: {
        id: true,
        description: true,
        categoryId: true,
        category: { select: { name: true } },
        priceDivisas: true,
        priceReferencial: true,
        priceStatus: true,
        isActive: true,
        updatedAt: true,
      },
    });

    if (priceDiff.anyChanged) {
      await recordAudit({
        tx,
        actor: auth.user,
        action: "PRODUCT_PRICE_UPDATED",
        entity: "Product",
        entityId: product.id,
        detail: buildPriceAuditDetail(product.description, priceDiff),
        metadata: {
          previousDivisas: priceDiff.previousDivisas,
          nextDivisas: priceDiff.nextDivisas,
          previousReferencial: priceDiff.previousReferencial,
          nextReferencial: priceDiff.nextReferencial,
        },
      });
    }

    if (infoChanged) {
      await recordAudit({
        tx,
        actor: auth.user,
        action: "PRODUCT_UPDATED",
        entity: "Product",
        entityId: product.id,
        detail: `Editó el producto "${product.description}" (${category.name}).`,
      });
    }

    return product;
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
      priceStatus: updated.priceStatus,
      isActive: updated.isActive,
      updatedAt: updated.updatedAt.toISOString(),
    },
  });
}
