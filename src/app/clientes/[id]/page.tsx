import * as React from "react";
import { notFound } from "next/navigation";
import { AppShell } from "@/src/components/layout/app-shell";
import { AccessDenied } from "@/src/components/auth/access-denied";
import {
  ClientDetailSkeleton,
  ClientDetailView,
} from "@/src/components/clients/client-detail-view";
import { checkPagePermission } from "@/src/lib/auth/current-user";
import { hasPermission } from "@/src/lib/auth/permissions";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";
import { getClientById } from "@/src/lib/clients/queries";
import { getClientAccountSummary } from "@/src/lib/payments/queries";

interface ClienteDetailPageProps {
  params: Promise<{ id: string }>;
}

async function AuthorizedClientDetailContent({ params }: ClienteDetailPageProps) {
  const { id } = await params;
  const [{ user, allowed, deniedMessage }, bcvIndicator, client, accountSummary] =
    await Promise.all([
      checkPagePermission(`/clientes/${id}`, "clients:read"),
      getBcvIndicatorData(),
      getClientById(id),
      getClientAccountSummary(id),
    ]);

  const userRole = user.role === "ADMIN" ? "admin" : "trabajador";

  if (!allowed) {
    return (
      <AppShell
        title="Ficha de cliente"
        subtitle="Detalle, historial de compras y estado de cuenta"
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={userRole}
      >
        <AccessDenied message={deniedMessage} />
      </AppShell>
    );
  }

  if (!client) {
    notFound();
  }

  return (
    <AppShell
      title={client.name}
      subtitle={`Ficha del cliente · ${client.rif}`}
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole={userRole}
    >
      <ClientDetailView
        client={client}
        accountSummary={accountSummary}
        bcvRate={bcvIndicator.hasRate ? bcvIndicator.value : null}
        canManage={hasPermission(user.role, "clients:manage")}
      />
    </AppShell>
  );
}

// Ficha individual de cliente (4.5)
export default function ClienteDetailPage({ params }: ClienteDetailPageProps) {
  return (
    <React.Suspense
      fallback={
        <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
          <ClientDetailSkeleton />
        </div>
      }
    >
      <AuthorizedClientDetailContent params={params} />
    </React.Suspense>
  );
}
