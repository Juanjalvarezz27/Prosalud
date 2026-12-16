import * as React from "react";
import { AccessDenied } from "@/src/components/auth/access-denied";
import { CostStructureClient } from "@/src/components/catalog/cost-structure-client";
import { ProductsListSkeleton } from "@/src/components/catalog/products-list";
import { AppShell } from "@/src/components/layout/app-shell";
import { checkPagePermission } from "@/src/lib/auth/current-user";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";
import { prisma } from "@/src/lib/prisma";

async function AuthorizedCostStructureContent() {
  const { user, allowed, deniedMessage } = await checkPagePermission(
    "/productos/costos",
    "products:manage"
  );
  const bcvIndicator = await getBcvIndicatorData();
  const userRole = user.role === "ADMIN" ? "admin" : "trabajador";

  if (!allowed) {
    return (
      <AppShell
        title="Estructura de costos"
        subtitle="Gestión confidencial de costos y precios de venta"
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={userRole}
      >
        <AccessDenied message={deniedMessage} />
      </AppShell>
    );
  }

  const categories = await prisma.category.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, isActive: true },
  });

  return (
    <CostStructureClient
      categories={categories}
      bcvIndicator={bcvIndicator}
      userName={user.name}
    />
  );
}

// Mesa de trabajo limpia para calcular y actualizar precios desde el costo (solo ADMIN)
export default function ProductosCostosPage() {
  return (
    <React.Suspense
      fallback={
        <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
          <ProductsListSkeleton />
        </div>
      }
    >
      <AuthorizedCostStructureContent />
    </React.Suspense>
  );
}
