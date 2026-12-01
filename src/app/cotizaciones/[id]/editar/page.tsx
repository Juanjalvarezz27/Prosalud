import * as React from "react";
import Link from "next/link";
import { AccessDenied } from "@/src/components/auth/access-denied";
import { AppShell } from "@/src/components/layout/app-shell";
import {
  QuoteBuilder,
  QuoteBuilderSkeleton,
} from "@/src/components/quotes/quote-builder";
import { Button, EmptyState } from "@/src/components/ui";
import { checkPagePermission } from "@/src/lib/auth/current-user";
import { hasPermission } from "@/src/lib/auth/permissions";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";
import { getQuotePrefillForBuilder } from "@/src/lib/quotes/prefill";

interface EditarCotizacionPageProps {
  params: Promise<{ id: string }>;
}

async function AuthorizedEditQuote({ params }: EditarCotizacionPageProps) {
  const { id } = await params;
  const [{ user, allowed, deniedMessage }, bcvIndicator] = await Promise.all([
    checkPagePermission(`/cotizaciones/${id}/editar`, "quotes:create_edit"),
    getBcvIndicatorData(),
  ]);

  const userRole = user.role === "ADMIN" ? "admin" : "trabajador";

  if (!allowed) {
    return (
      <AppShell
        title="Editar cotización"
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={userRole}
      >
        <AccessDenied message={deniedMessage} />
      </AppShell>
    );
  }

  const prefill = await getQuotePrefillForBuilder(id);
  if (!prefill) {
    return (
      <AppShell
        title="Cotización no encontrada"
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={userRole}
      >
        <EmptyState
          title="Cotización no disponible"
          description="Esta cotización no existe o superó su vigencia de 7 días."
          action={
            <Link href="/cotizaciones">
              <Button variant="primary">Volver al listado</Button>
            </Link>
          }
        />
      </AppShell>
    );
  }

  if (prefill.sourceQuote.isConverted) {
    return (
      <AppShell
        title={prefill.sourceQuote.quoteNumber}
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={userRole}
      >
        <EmptyState
          title="Cotización en solo lectura"
          description={`Ya fue convertida en Nota N° ${prefill.sourceQuote.convertedToNoteNumber ?? "—"} y no puede editarse (R3).`}
          action={
            <Link href={`/cotizaciones/${id}`}>
              <Button variant="primary">Ver detalle</Button>
            </Link>
          }
        />
      </AppShell>
    );
  }

  return (
    <QuoteBuilder
      mode="edit"
      quoteId={prefill.sourceQuote.id}
      quoteNumber={prefill.sourceQuote.quoteNumber}
      initialClient={prefill.initialClient}
      initialQuickClientName={prefill.initialQuickClientName}
      initialLines={prefill.initialLines}
      initialGlobalDiscount={prefill.initialGlobalDiscount}
      duplicateWarning={prefill.warning}
      canCreateClient={hasPermission(user.role, "clients:create")}
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole={userRole}
    />
  );
}

export default function EditarCotizacionPage({
  params,
}: EditarCotizacionPageProps) {
  return (
    <React.Suspense
      fallback={
        <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
          <QuoteBuilderSkeleton />
        </div>
      }
    >
      <AuthorizedEditQuote params={params} />
    </React.Suspense>
  );
}
