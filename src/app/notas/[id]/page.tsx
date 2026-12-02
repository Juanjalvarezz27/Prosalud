import * as React from "react";
import Link from "next/link";
import { AccessDenied } from "@/src/components/auth/access-denied";
import {
  DeliveryNoteDetailSkeleton,
  DeliveryNoteDetailView,
} from "@/src/components/delivery-notes/delivery-note-detail-view";
import { AppShell } from "@/src/components/layout/app-shell";
import { Button, EmptyState } from "@/src/components/ui";
import { checkPagePermission } from "@/src/lib/auth/current-user";
import { hasPermission } from "@/src/lib/auth/permissions";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";
import { getDeliveryNoteDetail } from "@/src/lib/delivery-notes/queries";

interface NotaDetallePageProps {
  params: Promise<{ id: string }>;
}

async function AuthorizedNoteDetail({ params }: NotaDetallePageProps) {
  const { id } = await params;
  const [{ user, allowed, deniedMessage }, bcvIndicator] = await Promise.all([
    checkPagePermission(`/notas/${id}`, "notes:read"),
    getBcvIndicatorData(),
  ]);

  const userRole = user.role === "ADMIN" ? "admin" : "trabajador";

  if (!allowed) {
    return (
      <AppShell
        title="Nota de entrega"
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={userRole}
      >
        <AccessDenied message={deniedMessage} />
      </AppShell>
    );
  }

  const note = await getDeliveryNoteDetail(id);
  if (!note) {
    return (
      <AppShell
        title="Nota no encontrada"
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={userRole}
      >
        <EmptyState
          title="Nota de entrega no disponible"
          description="No encontramos la nota de entrega solicitada."
          action={
            <Link href="/notas">
              <Button variant="primary">Volver al listado</Button>
            </Link>
          }
        />
      </AppShell>
    );
  }

  return (
    <DeliveryNoteDetailView
      note={note}
      canCreatePayment={hasPermission(user.role, "payments:create")}
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole={userRole}
    />
  );
}

export default function NotaDetallePage({ params }: NotaDetallePageProps) {
  return (
    <React.Suspense
      fallback={
        <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
          <DeliveryNoteDetailSkeleton />
        </div>
      }
    >
      <AuthorizedNoteDetail params={params} />
    </React.Suspense>
  );
}
