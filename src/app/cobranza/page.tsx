import * as React from "react";
import { AccessDenied } from "@/src/components/auth/access-denied";
import { AppShell } from "@/src/components/layout/app-shell";
import {
  ReceivablesClient,
  ReceivablesSkeleton,
} from "@/src/components/receivables/receivables-client";
import { checkPagePermission } from "@/src/lib/auth/current-user";
import { hasPermission } from "@/src/lib/auth/permissions";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";
import { listClientReceivables } from "@/src/lib/payments/queries";

interface CobranzaPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function AuthorizedReceivablesContent({ searchParams }: CobranzaPageProps) {
  const [{ user, allowed, deniedMessage }, bcvIndicator] = await Promise.all([
    checkPagePermission("/cobranza", "notes:read"),
    getBcvIndicatorData(),
  ]);

  const userRole = user.role === "ADMIN" ? "admin" : "trabajador";

  if (!allowed) {
    return (
      <AppShell
        title="Cobranza"
        subtitle="Cuentas por cobrar"
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={userRole}
      >
        <AccessDenied message={deniedMessage} />
      </AppShell>
    );
  }

  const resolvedParams = await searchParams;
  const initialData = await listClientReceivables(resolvedParams);

  return (
    <ReceivablesClient
      initialData={initialData}
      canCreatePayment={hasPermission(user.role, "payments:create")}
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole={userRole}
    />
  );
}

// Panel de cuentas por cobrar (7.9)
export default function CobranzaPage({ searchParams }: CobranzaPageProps) {
  return (
    <React.Suspense
      fallback={
        <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
          <ReceivablesSkeleton />
        </div>
      }
    >
      <AuthorizedReceivablesContent searchParams={searchParams} />
    </React.Suspense>
  );
}
