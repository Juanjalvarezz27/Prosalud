import * as React from "react";
import { notFound } from "next/navigation";
import { AppShell } from "@/src/components/layout/app-shell";
import { AccessDenied } from "@/src/components/auth/access-denied";
import {
  ProductDetailCard,
  ProductDetailSkeleton,
} from "@/src/components/catalog/product-detail-card";
import { checkPagePermission } from "@/src/lib/auth/current-user";
import { hasPermission } from "@/src/lib/auth/permissions";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";
import { computeProductPriceSummary } from "@/src/lib/catalog/pricing";
import {
  getProductDetailById,
  listCategoriesWithCounts,
} from "@/src/lib/catalog/queries";

interface ProductDetailPageProps {
  params: Promise<{ id: string }>;
}

async function AuthorizedProductDetail({ params }: ProductDetailPageProps) {
  const { id } = await params;
  const [{ user, allowed, deniedMessage }, bcvIndicator, product] =
    await Promise.all([
      checkPagePermission(`/productos/${id}`, "products:read"),
      getBcvIndicatorData(),
      getProductDetailById(id),
    ]);

  const userRole = user.role === "ADMIN" ? "admin" : "trabajador";

  if (!allowed) {
    return (
      <AppShell
        title="Detalle de producto"
        subtitle="Consulta de precios y equivalente en bolívares"
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={userRole}
      >
        <AccessDenied message={deniedMessage} />
      </AppShell>
    );
  }

  if (!product) {
    notFound();
  }

  const canManage = hasPermission(user.role, "products:manage");
  const categories = canManage ? await listCategoriesWithCounts() : [];

  const pricing = computeProductPriceSummary({
    priceDivisas: product.priceDivisas,
    priceReferencial: product.priceReferencial,
    bcvRateValue: bcvIndicator.value,
  });

  return (
    <AppShell
      title="Detalle de producto"
      subtitle={product.categoryName}
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole={userRole}
    >
      <ProductDetailCard
        product={product}
        pricing={pricing}
        bcvIndicator={bcvIndicator}
        canManage={canManage}
        categories={categories}
      />
    </AppShell>
  );
}

// Vista de detalle de producto con equivalente en Bs a tasa vigente (3.3)
export default function ProductoDetallePage({
  params,
}: ProductDetailPageProps) {
  return (
    <React.Suspense
      fallback={
        <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
          <ProductDetailSkeleton />
        </div>
      }
    >
      <AuthorizedProductDetail params={params} />
    </React.Suspense>
  );
}
