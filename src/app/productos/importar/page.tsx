import * as React from "react";
import { AppShell } from "@/src/components/layout/app-shell";
import { AccessDenied } from "@/src/components/auth/access-denied";
import {
  ProductImportClient,
  ProductImportSkeleton,
} from "@/src/components/catalog/product-import-client";
import { checkPagePermission } from "@/src/lib/auth/current-user";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";

async function AuthorizedImportContent() {
  const [{ user, allowed, deniedMessage }, bcvIndicator] = await Promise.all([
    checkPagePermission("/productos/importar", "products:import"),
    getBcvIndicatorData(),
  ]);

  const userRole = user.role === "ADMIN" ? "admin" : "trabajador";

  if (!allowed) {
    return (
      <AppShell
        title="Importar catálogo"
        subtitle="Carga masiva de productos desde Excel"
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={userRole}
      >
        <AccessDenied message={deniedMessage} />
      </AppShell>
    );
  }

  return (
    <AppShell
      title="Importar catálogo"
      subtitle="Carga y actualización masiva de precios desde Excel (.xlsx)"
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole="admin"
    >
      <ProductImportClient />
    </AppShell>
  );
}

// Vista de importación Excel protegida para administrador (3.6)
export default function ImportarProductosPage() {
  return (
    <React.Suspense
      fallback={
        <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
          <ProductImportSkeleton />
        </div>
      }
    >
      <AuthorizedImportContent />
    </React.Suspense>
  );
}
