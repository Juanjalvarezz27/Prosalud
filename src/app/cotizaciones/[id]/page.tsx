import * as React from "react";
import Link from "next/link";
import { AccessDenied } from "@/src/components/auth/access-denied";
import { AppShell } from "@/src/components/layout/app-shell";
import {
  QuoteDetailSkeleton,
  QuoteDetailView,
} from "@/src/components/quotes/quote-detail-view";
import { Button, EmptyState } from "@/src/components/ui";
import { checkPagePermission } from "@/src/lib/auth/current-user";
import { hasPermission } from "@/src/lib/auth/permissions";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";
import { getQuoteDetail } from "@/src/lib/quotes/queries";

interface CotizacionDetallePageProps {
  params: Promise<{ id: string }>;
}

async function AuthorizedQuoteDetail({ params }: CotizacionDetallePageProps) {
  const { id } = await params;
  const [{ user, allowed, deniedMessage }, bcvIndicator] = await Promise.all([
    checkPagePermission(`/cotizaciones/${id}`, "quotes:read"),
    getBcvIndicatorData(),
  ]);

  const userRole = user.role === "ADMIN" ? "admin" : "trabajador";

  if (!allowed) {
    return (
      <AppShell
        title="Cotización"
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={userRole}
      >
        <AccessDenied message={deniedMessage} />
      </AppShell>
    );
  }

  const quote = await getQuoteDetail(id);
  if (!quote) {
    return (
      <AppShell
        title="Cotización no encontrada"
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={userRole}
      >
        <EmptyState
          title="Cotización no disponible"
          description="Esta cotización no existe o superó su vigencia de 7 días sin convertirse en nota de entrega."
          action={
            <Link href="/cotizaciones">
              <Button variant="primary">Volver al listado</Button>
            </Link>
          }
        />
      </AppShell>
    );
  }

  return (
    <QuoteDetailView
      quote={quote}
      canEdit={hasPermission(user.role, "quotes:create_edit")}
      canCreateClient={hasPermission(user.role, "clients:create")}
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole={userRole}
    />
  );
}

export default function CotizacionDetallePage({
  params,
}: CotizacionDetallePageProps) {
  return (
    <React.Suspense
      fallback={
        <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
          <QuoteDetailSkeleton />
        </div>
      }
    >
      <AuthorizedQuoteDetail params={params} />
    </React.Suspense>
  );
}
