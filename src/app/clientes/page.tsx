import * as React from "react";
import { AppShell } from "@/src/components/layout/app-shell";
import { AccessDenied } from "@/src/components/auth/access-denied";
import { ClientsListSkeleton } from "@/src/components/clients/clients-list";
import { ClientsPageClient } from "@/src/components/clients/clients-page-client";
import { checkPagePermission } from "@/src/lib/auth/current-user";
import { hasPermission } from "@/src/lib/auth/permissions";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";
import { listClientsPaginated } from "@/src/lib/clients/queries";

interface ClientesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function AuthorizedClientsContent({ searchParams }: ClientesPageProps) {
  const { user, allowed, deniedMessage } = await checkPagePermission(
    "/clientes",
    "clients:read"
  );
  const bcvIndicator = await getBcvIndicatorData();

  const userRole = user.role === "ADMIN" ? "admin" : "trabajador";

  if (!allowed) {
    return (
      <AppShell
        title="Clientes"
        subtitle="Directorio de clientes, RIF y contacto WhatsApp"
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={userRole}
      >
        <AccessDenied message={deniedMessage} />
      </AppShell>
    );
  }

  const resolvedParams = await searchParams;
  const initialData = await listClientsPaginated(resolvedParams);

  return (
    <ClientsPageClient
      initialData={initialData}
      canCreate={hasPermission(user.role, "clients:create")}
      canManage={hasPermission(user.role, "clients:manage")}
      canCreatePayment={hasPermission(user.role, "payments:create")}
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole={userRole}
    />
  );
}

// Directorio paginado de clientes accesible para admin y trabajador (4.2)
export default function ClientesPage({ searchParams }: ClientesPageProps) {
  return (
    <React.Suspense
      fallback={
        <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
          <ClientsListSkeleton />
        </div>
      }
    >
      <AuthorizedClientsContent searchParams={searchParams} />
    </React.Suspense>
  );
}
