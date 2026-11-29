import * as React from "react";
import { AppShell } from "@/src/components/layout/app-shell";
import { AccessDenied } from "@/src/components/auth/access-denied";
import {
  ClientImportClient,
  ClientImportSkeleton,
} from "@/src/components/clients/client-import-client";
import { checkPagePermission } from "@/src/lib/auth/current-user";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";

async function AuthorizedClientImportContent() {
  const [{ user, allowed, deniedMessage }, bcvIndicator] = await Promise.all([
    checkPagePermission("/clientes/importar", "clients:manage"),
    getBcvIndicatorData(),
  ]);

  const userRole = user.role === "ADMIN" ? "admin" : "trabajador";

  return (
    <AppShell
      title="Importar clientes"
      subtitle="Carga masiva desde Excel con vista previa y control de duplicados"
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole={userRole}
    >
      {allowed ? <ClientImportClient /> : <AccessDenied message={deniedMessage} />}
    </AppShell>
  );
}

// Importación masiva de clientes desde Excel (solo ADMIN, 4.6)
export default function ClientesImportarPage() {
  return (
    <React.Suspense
      fallback={
        <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
          <ClientImportSkeleton />
        </div>
      }
    >
      <AuthorizedClientImportContent />
    </React.Suspense>
  );
}
