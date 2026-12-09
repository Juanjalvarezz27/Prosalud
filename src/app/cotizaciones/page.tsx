import * as React from "react";
import { AppShell } from "@/src/components/layout/app-shell";
import { AccessDenied } from "@/src/components/auth/access-denied";
import { QuotesListSkeleton } from "@/src/components/quotes/quotes-list";
import { QuotesPageClient } from "@/src/components/quotes/quotes-page-client";
import { checkPagePermission } from "@/src/lib/auth/current-user";
import { hasPermission } from "@/src/lib/auth/permissions";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";
import { getClientById } from "@/src/lib/clients/queries";
import { listQuotes } from "@/src/lib/quotes/queries";

interface CotizacionesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function AuthorizedQuotesContent({ searchParams }: CotizacionesPageProps) {
  const { user, allowed, deniedMessage } = await checkPagePermission(
    "/cotizaciones",
    "quotes:read"
  );
  const bcvIndicator = await getBcvIndicatorData();

  const userRole = user.role === "ADMIN" ? "admin" : "trabajador";

  if (!allowed) {
    return (
      <AppShell
        title="Cotizaciones"
        subtitle="Presupuestos con vigencia de 7 días y doble totalización"
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={userRole}
      >
        <AccessDenied message={deniedMessage} />
      </AppShell>
    );
  }

  const resolvedParams = await searchParams;
  const canCreateQuote = hasPermission(user.role, "quotes:create_edit");
  const canDeleteQuote = hasPermission(user.role, "quotes:delete");
  const rawQuoteId = resolvedParams.quoteId;
  const initialSelectedQuoteId =
    typeof rawQuoteId === "string" ? rawQuoteId.trim() || null : null;
  const rawNewForClient = resolvedParams.newForClient;
  const newForClientId =
    typeof rawNewForClient === "string" ? rawNewForClient.trim() || null : null;
  const openCreateOnLoad = resolvedParams.new === "1";

  const [initialData, preselectedClient] = await Promise.all([
    listQuotes(resolvedParams),
    newForClientId ? getClientById(newForClientId) : Promise.resolve(null),
  ]);
  const initialClient =
    preselectedClient && preselectedClient.isActive ? preselectedClient : null;

  return (
    <QuotesPageClient
      initialData={initialData}
      initialSelectedQuoteId={initialSelectedQuoteId}
      initialClient={initialClient}
      initialOpenCreate={openCreateOnLoad}
      canCreateQuote={canCreateQuote}
      canDeleteQuote={canDeleteQuote}
      canCreateClient={hasPermission(user.role, "clients:create")}
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole={userRole}
    />
  );
}

// Listado paginado de cotizaciones con filtros y vigencia (5.2)
export default function CotizacionesPage({ searchParams }: CotizacionesPageProps) {
  return (
    <React.Suspense
      fallback={
        <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
          <QuotesListSkeleton />
        </div>
      }
    >
      <AuthorizedQuotesContent searchParams={searchParams} />
    </React.Suspense>
  );
}
