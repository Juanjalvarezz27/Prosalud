import * as React from "react";
import { AppShell } from "@/src/components/layout/app-shell";
import { AccessDenied } from "@/src/components/auth/access-denied";
import { AuditList, AuditListSkeleton } from "@/src/components/audit/audit-list";
import { checkPagePermission } from "@/src/lib/auth/current-user";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";
import { listAuditLogsPaginated } from "@/src/lib/audit/queries";

interface AuditPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function AuthorizedAuditContent({ searchParams }: AuditPageProps) {
  const [{ user, allowed, deniedMessage }, bcvIndicator] = await Promise.all([
    checkPagePermission("/auditoria", "audit:read"),
    getBcvIndicatorData(),
  ]);

  if (!allowed) {
    return (
      <AppShell
        title="Auditoría"
        subtitle="Historial de acciones sensibles del sistema"
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={user.role === "ADMIN" ? "admin" : "trabajador"}
      >
        <AccessDenied message={deniedMessage} />
      </AppShell>
    );
  }

  const resolvedParams = await searchParams;
  const initialData = await listAuditLogsPaginated(resolvedParams);

  return (
    <AppShell
      title="Auditoría"
      subtitle="Registro cronológico de acciones sensibles"
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole="admin"
    >
      <AuditList initialData={initialData} />
    </AppShell>
  );
}

// Vista paginada de auditoría protegida para administrador (1.8)
export default function AuditoriaPage({ searchParams }: AuditPageProps) {
  return (
    <React.Suspense
      fallback={
        <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
          <AuditListSkeleton />
        </div>
      }
    >
      <AuthorizedAuditContent searchParams={searchParams} />
    </React.Suspense>
  );
}
