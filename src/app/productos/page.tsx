import * as React from "react";
import { AppShell } from "@/src/components/layout/app-shell";
import { AccessDenied } from "@/src/components/auth/access-denied";
import { ProductsListSkeleton } from "@/src/components/catalog/products-list";
import { ProductsPageClient } from "@/src/components/catalog/products-page-client";
import { checkPagePermission } from "@/src/lib/auth/current-user";
import { hasPermission } from "@/src/lib/auth/permissions";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";
import { listProductsPaginated } from "@/src/lib/catalog/queries";

interface ProductosPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function AuthorizedProductsContent({ searchParams }: ProductosPageProps) {
  const { user, allowed, deniedMessage } = await checkPagePermission(
    "/productos",
    "products:read"
  );
  const bcvIndicator = await getBcvIndicatorData();

  const userRole = user.role === "ADMIN" ? "admin" : "trabajador";

  if (!allowed) {
    return (
      <AppShell
        title="Productos"
        subtitle="Catálogo completo con precios en Divisas y Referencial"
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={userRole}
      >
        <AccessDenied message={deniedMessage} />
      </AppShell>
    );
  }

  const resolvedParams = await searchParams;
  const canManage = hasPermission(user.role, "products:manage");
  const initialData = await listProductsPaginated(resolvedParams, {
    includeCosts: canManage,
  });

  return (
    <ProductsPageClient
      initialData={initialData}
      canManage={canManage}
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole={userRole}
    />
  );
}

// Listado paginado de productos accesible para admin y trabajador (3.2)
export default function ProductosPage({ searchParams }: ProductosPageProps) {
  return (
    <React.Suspense
      fallback={
        <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
          <ProductsListSkeleton />
        </div>
      }
    >
      <AuthorizedProductsContent searchParams={searchParams} />
    </React.Suspense>
  );
}
