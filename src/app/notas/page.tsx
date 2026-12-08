import * as React from "react";
import { AccessDenied } from "@/src/components/auth/access-denied";
import { DeliveryNotesListSkeleton } from "@/src/components/delivery-notes/delivery-notes-list";
import { DeliveryNotesPageClient } from "@/src/components/delivery-notes/delivery-notes-page-client";
import { AppShell } from "@/src/components/layout/app-shell";
import { checkPagePermission } from "@/src/lib/auth/current-user";
import { hasPermission } from "@/src/lib/auth/permissions";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";
import { getClientById } from "@/src/lib/clients/queries";
import { listDeliveryNotes } from "@/src/lib/delivery-notes/queries";

interface NotasPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function AuthorizedNotesContent({ searchParams }: NotasPageProps) {
  const [{ user, allowed, deniedMessage }, bcvIndicator] = await Promise.all([
    checkPagePermission("/notas", "notes:read"),
    getBcvIndicatorData(),
  ]);

  const userRole = user.role === "ADMIN" ? "admin" : "trabajador";

  if (!allowed) {
    return (
      <AppShell
        title="Notas de entrega"
        subtitle="Notas emitidas, saldos referenciales y estado de vigencia"
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={userRole}
      >
        <AccessDenied message={deniedMessage} />
      </AppShell>
    );
  }

  const resolvedParams = await searchParams;
  const rawNoteId = resolvedParams.noteId;
  const initialSelectedNoteId =
    typeof rawNoteId === "string" ? rawNoteId.trim() || null : null;
  const rawNewForClient = resolvedParams.newForClient;
  const newForClientId =
    typeof rawNewForClient === "string" ? rawNewForClient.trim() || null : null;
  const openCreateOnLoad = resolvedParams.new === "1";

  const [initialData, preselectedClient] = await Promise.all([
    listDeliveryNotes(resolvedParams),
    newForClientId ? getClientById(newForClientId) : Promise.resolve(null),
  ]);
  const initialClient =
    preselectedClient && preselectedClient.isActive ? preselectedClient : null;

  return (
    <DeliveryNotesPageClient
      initialData={initialData}
      initialSelectedNoteId={initialSelectedNoteId}
      initialClient={initialClient}
      initialOpenCreate={openCreateOnLoad}
      canCreateNote={hasPermission(user.role, "notes:create")}
      canVoidNote={hasPermission(user.role, "notes:void")}
      canCreatePayment={hasPermission(user.role, "payments:create")}
      canCreateClient={hasPermission(user.role, "clients:create")}
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole={userRole}
    />
  );
}

// Listado paginado de notas de entrega (6.5)
export default function NotasPage({ searchParams }: NotasPageProps) {
  return (
    <React.Suspense
      fallback={
        <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
          <DeliveryNotesListSkeleton />
        </div>
      }
    >
      <AuthorizedNotesContent searchParams={searchParams} />
    </React.Suspense>
  );
}
