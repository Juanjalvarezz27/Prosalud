import * as React from "react";
import { AccessDenied } from "@/src/components/auth/access-denied";
import { AppShell } from "@/src/components/layout/app-shell";
import {
  QuoteBuilder,
  QuoteBuilderSkeleton,
} from "@/src/components/quotes/quote-builder";
import { checkPagePermission } from "@/src/lib/auth/current-user";
import { hasPermission } from "@/src/lib/auth/permissions";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";
import { getQuotePrefillForBuilder } from "@/src/lib/quotes/prefill";

interface NuevaCotizacionPageProps {
  searchParams: Promise<{ from?: string }>;
}

async function AuthorizedNewQuoteContent({
  searchParams,
}: NuevaCotizacionPageProps) {
  const [{ user, allowed, deniedMessage }, bcvIndicator, resolvedSearch] =
    await Promise.all([
      checkPagePermission("/cotizaciones/nueva", "quotes:create_edit"),
      getBcvIndicatorData(),
      searchParams,
    ]);

  const userRole = user.role === "ADMIN" ? "admin" : "trabajador";

  if (!allowed) {
    return (
      <AppShell
        title="Nueva cotización"
        subtitle="Selecciona el cliente, agrega productos y revisa los totales dobles"
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={userRole}
      >
        <AccessDenied message={deniedMessage} />
      </AppShell>
    );
  }

  const fromId = resolvedSearch.from?.trim() || undefined;
  const prefill = fromId ? await getQuotePrefillForBuilder(fromId) : null;

  return (
    <QuoteBuilder
      mode="create"
      initialClient={prefill?.initialClient ?? null}
      initialQuickClientName={prefill?.initialQuickClientName ?? ""}
      initialLines={prefill?.initialLines ?? []}
      initialGlobalDiscount={prefill?.initialGlobalDiscount ?? null}
      duplicateWarning={prefill?.warning ?? null}
      canCreateClient={hasPermission(user.role, "clients:create")}
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole={userRole}
    />
  );
}

// Flujo guiado de creación (y duplicación con ?from=) de cotización (5.3 a 5.8)
export default function NuevaCotizacionPage({
  searchParams,
}: NuevaCotizacionPageProps) {
  return (
    <React.Suspense
      fallback={
        <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
          <QuoteBuilderSkeleton />
        </div>
      }
    >
      <AuthorizedNewQuoteContent searchParams={searchParams} />
    </React.Suspense>
  );
}
