import * as React from "react";
import { AppShell } from "@/src/components/layout/app-shell";
import {
  BcvRatesList,
  BcvRatesSkeleton,
} from "@/src/components/bcv/bcv-rates-list";
import { requireUser } from "@/src/lib/auth/current-user";
import { getBcvIndicatorData, listBcvRatesPaginated } from "@/src/lib/bcv/queries";

interface TasasPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function BcvRatesContent({ searchParams }: TasasPageProps) {
  const [user, bcvIndicator, resolvedParams] = await Promise.all([
    requireUser("/tasas"),
    getBcvIndicatorData(),
    searchParams,
  ]);

  const initialData = await listBcvRatesPaginated(resolvedParams);
  const isAdmin = user.role === "ADMIN";

  return (
    <AppShell
      title="Tasa BCV"
      subtitle="Indicador vigente e historial inmutable de tasas"
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole={isAdmin ? "admin" : "trabajador"}
    >
      <BcvRatesList
        initialData={initialData}
        indicator={bcvIndicator}
        isAdmin={isAdmin}
      />
    </AppShell>
  );
}

// Pantalla de historial paginado de tasas BCV (2.7)
export default function TasasPage({ searchParams }: TasasPageProps) {
  return (
    <React.Suspense
      fallback={
        <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
          <BcvRatesSkeleton />
        </div>
      }
    >
      <BcvRatesContent searchParams={searchParams} />
    </React.Suspense>
  );
}
