import * as React from "react";
import Link from "next/link";
import { AppShell } from "@/src/components/layout/app-shell";
import {
  Badge,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  SkeletonCard,
  SkeletonStat,
} from "@/src/components/ui";
import { requireUser } from "@/src/lib/auth/current-user";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";

async function AuthenticatedHome() {
  const [user, bcvIndicator] = await Promise.all([
    requireUser("/"),
    getBcvIndicatorData(),
  ]);
  const isAdmin = user.role === "ADMIN";
  const roleLabel = isAdmin ? "Administrador" : "Trabajador";

  return (
    <AppShell
      title="Panel Principal"
      subtitle={`Sesión activa: ${user.name} · ${roleLabel}`}
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole={isAdmin ? "admin" : "trabajador"}
    >
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card layer={2} padding="lg" className="lg:col-span-5">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ps-text-secondary)]">
                Tasa BCV vigente
              </span>
              <Badge
                variant={
                  !bcvIndicator.hasRate
                    ? "danger"
                    : bcvIndicator.isOutdated
                      ? "warning"
                      : "success"
                }
              >
                {!bcvIndicator.hasRate
                  ? "Sin tasa"
                  : bcvIndicator.isOutdated
                    ? "Desactualizada"
                    : "Vigente"}
              </Badge>
            </div>
            <p className="mt-2 text-3xl font-bold tracking-tight text-[var(--ps-text)] ps-tabular">
              {bcvIndicator.formattedValue}
            </p>
            <CardDescription className="mt-1">
              Fecha valor:{" "}
              <span className="font-medium text-[var(--ps-text)] ps-tabular">
                {bcvIndicator.formattedDate}
              </span>{" "}
              · Fuente:{" "}
              <span className="font-medium text-[var(--ps-text)]">
                {bcvIndicator.sourceLabel}
              </span>
            </CardDescription>
          </CardHeader>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href={isAdmin ? "/tasas?manual=1" : "/tasas"}
              className="ps-pressable inline-flex min-h-9 items-center justify-center rounded-full border border-[var(--ps-border)] bg-white px-3.5 text-xs font-semibold text-[var(--ps-text)] shadow-xs hover:bg-[var(--ps-surface-subtle)]"
            >
              {isAdmin ? "Gestionar tasa BCV" : "Ver detalle de tasa"}
            </Link>
          </div>
        </Card>

        <Card layer={1} padding="lg" className="lg:col-span-7">
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>Bienvenido, {user.name}</CardTitle>
              <Badge variant={isAdmin ? "success" : "info"}>
                {roleLabel}
              </Badge>
            </div>
            <CardDescription>
              Sistema operativo privado de ProSalud Servicios Integrales, C.A.
              Aquí se irán integrando los resúmenes de cotizaciones, notas de entrega y alertas de cobro.
            </CardDescription>
          </CardHeader>
          <p className="mt-3 text-xs text-[var(--ps-text-secondary)]">
            Correo: <span className="font-medium text-[var(--ps-text)]">{user.email}</span>
          </p>
        </Card>
      </section>
    </AppShell>
  );
}

function HomeSkeleton() {
  return (
    <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <SkeletonStat />
        </div>
        <div className="lg:col-span-4">
          <SkeletonCard />
        </div>
      </div>
    </div>
  );
}

// Panel principal autenticado (sin sesión redirige a /login)
export default function Home() {
  return (
    <React.Suspense fallback={<HomeSkeleton />}>
      <AuthenticatedHome />
    </React.Suspense>
  );
}
