import * as React from "react";
import { AccessDenied } from "@/src/components/auth/access-denied";
import { CollectionAlertsCard } from "@/src/components/dashboard/collection-alerts-card";
import { DashboardFiltersBar } from "@/src/components/dashboard/dashboard-filters-bar";
import { DashboardKpisGrid } from "@/src/components/dashboard/dashboard-kpis";
import { DashboardSkeleton } from "@/src/components/dashboard/dashboard-skeleton";
import { MonthlySalesChart } from "@/src/components/dashboard/monthly-sales-chart";
import { RankingsSection } from "@/src/components/dashboard/rankings-section";
import { AppShell } from "@/src/components/layout/app-shell";
import { checkPagePermission } from "@/src/lib/auth/current-user";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";
import { getDashboardStats } from "@/src/lib/dashboard/queries";

interface EstadisticasPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function AuthenticatedStatsContent({ searchParams }: EstadisticasPageProps) {
  const { user, allowed, deniedMessage } = await checkPagePermission(
    "/estadisticas",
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
        title="Estadísticas"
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
      title="Estadísticas"
      subtitle={`Resumen comercial, cobros y cartera · ${roleLabel}${
        isAdmin ? "" : " · Solo lectura"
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
          className="grid grid-cols-1 gap-4"
        >
          <MonthlySalesChart data={stats.monthlySales} />
          <CollectionAlertsCard
            alerts={stats.alerts}
            clientOpenNotesByClientKey={stats.clientOpenNotesByClientKey}
            totalAlertsCount={stats.totalAlertsCount}
            bcvRate={numericBcvRate}
          />
        </section>

        <RankingsSection
          topProducts={stats.rankings.topProducts}
          topClients={stats.rankings.topClients}
        />
      </div>
    </AppShell>
  );
}

// Vista dedicada de estadísticas, alertas y rankings
export default function EstadisticasPage({ searchParams }: EstadisticasPageProps) {
  return (
    <React.Suspense fallback={<DashboardSkeleton />}>
      <AuthenticatedStatsContent searchParams={searchParams} />
    </React.Suspense>
  );
}
