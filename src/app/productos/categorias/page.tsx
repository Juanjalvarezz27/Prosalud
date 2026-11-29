import * as React from "react";
import { AppShell } from "@/src/components/layout/app-shell";
import { AccessDenied } from "@/src/components/auth/access-denied";
import {
  CategoriesManager,
  CategoriesManagerSkeleton,
} from "@/src/components/catalog/categories-manager";
import { checkPagePermission } from "@/src/lib/auth/current-user";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";
import { listCategoriesWithCounts } from "@/src/lib/catalog/queries";

async function AuthorizedCategoriesContent() {
  const [{ user, allowed, deniedMessage }, bcvIndicator] = await Promise.all([
    checkPagePermission("/productos/categorias", "products:manage"),
    getBcvIndicatorData(),
  ]);

  const userRole = user.role === "ADMIN" ? "admin" : "trabajador";

  if (!allowed) {
    return (
      <AppShell
        title="Categorías"
        subtitle="Gestión de categorías y marcas del catálogo"
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={userRole}
      >
        <AccessDenied message={deniedMessage} />
      </AppShell>
    );
  }

  const initialCategories = await listCategoriesWithCounts();

  return (
    <AppShell
      title="Categorías"
      subtitle="Crear, editar y desactivar categorías del catálogo"
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole="admin"
    >
      <CategoriesManager initialCategories={initialCategories} />
    </AppShell>
  );
}

// Vista de gestión de categorías protegida para administrador (3.4)
export default function CategoriasPage() {
  return (
    <React.Suspense
      fallback={
        <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
          <CategoriesManagerSkeleton />
        </div>
      }
    >
      <AuthorizedCategoriesContent />
    </React.Suspense>
  );
}
