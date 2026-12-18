import * as React from "react";
import { AccessDenied } from "@/src/components/auth/access-denied";
import { FiscalPageClient } from "@/src/components/fiscal/fiscal-page-client";
import { AppShell } from "@/src/components/layout/app-shell";
import { Skeleton } from "@/src/components/ui";
import { checkPagePermission } from "@/src/lib/auth/current-user";
import { hasPermission } from "@/src/lib/auth/permissions";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";
import { formatCalendarDateIso, getCaracasCalendarDate } from "@/src/lib/dates";
import { ensureFiscalConfig, listFiscalDocuments } from "@/src/lib/fiscal/service";

async function AuthorizedFiscalContent() {
  const { user, allowed, deniedMessage } = await checkPagePermission(
    "/facturacion",
    "fiscal:read"
  );
  const bcvIndicator = await getBcvIndicatorData();
  const userRole = user.role === "ADMIN" ? "admin" : "trabajador";

  if (!allowed) {
    return (
      <AppShell
        title="Facturación Fiscal"
        subtitle="Módulo independiente SENIAT"
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={userRole}
      >
        <AccessDenied message={deniedMessage} />
      </AppShell>
    );
  }

  const nowCal = getCaracasCalendarDate();
  const todayIso = formatCalendarDateIso(nowCal);
  const [initialConfig, initialList] = await Promise.all([
    ensureFiscalConfig(),
    listFiscalDocuments({
      page: 1,
      pageSize: 20,
      tipoDocumento: "FACTURA",
      from: todayIso,
      to: todayIso,
    }),
  ]);

  return (
    <FiscalPageClient
      initialList={initialList}
      initialConfig={initialConfig}
      initialDateIso={todayIso}
      canCreate={hasPermission(user.role, "fiscal:create")}
      canVoid={hasPermission(user.role, "fiscal:void")}
      canConfig={hasPermission(user.role, "fiscal:config")}
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole={userRole}
    />
  );
}

// Vista independiente del módulo de Facturación Fiscal SENIAT
export default function FacturacionPage() {
  return (
    <React.Suspense
      fallback={
        <div className="ps-canvas min-h-screen w-full space-y-4 p-4 sm:p-6">
          <Skeleton className="h-12 w-72" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-80 w-full" />
        </div>
      }
    >
      <AuthorizedFiscalContent />
    </React.Suspense>
  );
}
