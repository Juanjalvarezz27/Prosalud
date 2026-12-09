import * as React from "react";
import { AccessDenied } from "@/src/components/auth/access-denied";
import { CollectionAlertsCard } from "@/src/components/dashboard/collection-alerts-card";
import { DashboardFiltersBar } from "@/src/components/dashboard/dashboard-filters-bar";
import { DashboardKpisGrid } from "@/src/components/dashboard/dashboard-kpis";
import { DashboardSkeleton } from "@/src/components/dashboard/dashboard-skeleton";
import { MonthlySalesChart } from "@/src/components/dashboard/monthly-sales-chart";
import { PaymentMethodsCard } from "@/src/components/dashboard/payment-methods-card";
import { RankingsSection } from "@/src/components/dashboard/rankings-section";
import { AppShell } from "@/src/components/layout/app-shell";
import { checkPagePermission } from "@/src/lib/auth/current-user";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";
import { getDashboardStats } from "@/src/lib/dashboard/queries";

interface HomePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function AuthenticatedHome({ searchParams }: HomePageProps) {
  const { user, allowed, deniedMessage } = await checkPagePermission(
    "/",
    "stats:read"
  );
  const [bcvIndicator, resolvedParams] = await Promise.all([
    getBcvIndicatorData(),
    searchParams,
  ]);

  const isAdmin = user.role === "ADMIN";
  const userRole = isAdmin ? "admin" : "trabajador";
  const roleLabel = isAdmin ? "Administrador" : "Trabajador";

  if (!allowed) {
    return (
      <AppShell
        title="Panel Principal"
        subtitle={`Sesión activa: ${user.name} · ${roleLabel}`}
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={userRole}
      >
        <AccessDenied message={deniedMessage} />
      </AppShell>
    );
  }

  const stats = await getDashboardStats(resolvedParams);
  const numericBcvRate = bcvIndicator.value
    ? Number(bcvIndicator.value)
    : null;

  return (
    <AppShell
      title="Panel Principal"
      subtitle={`Sesión activa: ${user.name} · ${roleLabel}${
        isAdmin ? "" : " · Estadísticas en solo lectura"
      }`}
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole={userRole}
    >
      <div className="space-y-4">
        <DashboardFiltersBar
          key={`${stats.filters.from}:${stats.filters.to}`}
          filters={stats.filters}
          bcvIndicator={bcvIndicator}
        />

        <DashboardKpisGrid
          kpis={stats.kpis}
          receivables={stats.receivables}
        />

        <section
          aria-label="Evolución y alertas de cobro"
          className="grid grid-cols-1 gap-4 lg:grid-cols-12"
        >
          <div className="lg:col-span-7">
            <MonthlySalesChart data={stats.monthlySales} />
          </div>
          <div className="lg:col-span-5">
            <CollectionAlertsCard
              alerts={stats.alerts}
              totalAlertsCount={stats.totalAlertsCount}
              bcvRate={numericBcvRate}
            />
          </div>
        </section>

        <PaymentMethodsCard
          paymentMethods={stats.paymentMethods}
          receivables={stats.receivables}
        />

        <RankingsSection
          topProducts={stats.rankings.topProducts}
          topClients={stats.rankings.topClients}
          salesByWorker={stats.rankings.salesByWorker}
        />
      </div>
    </AppShell>
  );
}

// Panel principal autenticado (sin sesión redirige a /login)
export default function Home({ searchParams }: HomePageProps) {
  return (
    <React.Suspense fallback={<DashboardSkeleton />}>
      <AuthenticatedHome searchParams={searchParams} />
    </React.Suspense>
  );
}
