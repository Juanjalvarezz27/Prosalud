import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Calendar,
  ClipboardList,
  FileText,
  Package,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { AppShell } from "@/src/components/layout/app-shell";
import { Badge, Card, CardDescription, CardHeader, CardTitle, Skeleton } from "@/src/components/ui";
import { requireUser } from "@/src/lib/auth/current-user";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";
import { formatCaracasIsoDate, formatDateVe } from "@/src/lib/dates";

const QUICK_LINKS = [
  {
    href: "/cotizaciones?new=1",
    title: "Nueva cotización",
    description: "Prepara un presupuesto rápido o para un cliente registrado.",
    icon: ClipboardList,
    accent: "bg-[var(--ps-green-soft)] text-[var(--ps-green-700)]",
  },
  {
    href: "/notas?new=1",
    title: "Nueva nota de entrega",
    description: "Emite una nota directa a crédito o contado.",
    icon: FileText,
    accent: "bg-sky-50 text-sky-700",
  },
  {
    href: "/cobranza",
    title: "Cobranza",
    description: "Revisa saldos pendientes y registra abonos en $ o Bs.",
    icon: Wallet,
    accent: "bg-amber-50 text-amber-700",
  },
  {
    href: "/estadisticas",
    title: "Estadísticas",
    description: "Consulta ventas, cobros mensuales, alertas y rankings.",
    icon: BarChart3,
    accent: "bg-indigo-50 text-indigo-700",
  },
  {
    href: "/productos",
    title: "Productos",
    description: "Consulta precios en divisas, referencial y Bs.",
    icon: Package,
    accent: "bg-emerald-50 text-emerald-700",
  },
  {
    href: "/clientes",
    title: "Clientes",
    description: "Directorio, RIF, teléfonos y estado de cuenta.",
    icon: Users,
    accent: "bg-slate-100 text-slate-700",
  },
];

function HomeWelcomeSkeleton() {
  return (
    <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <Skeleton className="h-36 w-full rounded-[var(--ps-radius-xl)]" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-28 w-full rounded-[var(--ps-radius-xl)]" />
          <Skeleton className="h-28 w-full rounded-[var(--ps-radius-xl)]" />
          <Skeleton className="h-28 w-full rounded-[var(--ps-radius-xl)]" />
        </div>
      </div>
    </div>
  );
}

async function AuthenticatedWelcome() {
  const user = await requireUser("/");
  const bcvIndicator = await getBcvIndicatorData();

  const isAdmin = user.role === "ADMIN";
  const userRole = isAdmin ? "admin" : "trabajador";
  const roleLabel = isAdmin ? "Administrador" : "Trabajador";
  const todayLabel = formatDateVe(formatCaracasIsoDate(new Date()));

  return (
    <AppShell
      title="Inicio"
      subtitle={`Sesión activa: ${user.name} · ${roleLabel}`}
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole={userRole}
    >
      <div className="space-y-4">
        <Card layer={2} padding="md" className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ps-text-secondary)]">
              <Calendar className="h-3.5 w-3.5 text-[var(--ps-green-700)]" aria-hidden="true" />
              <span>{todayLabel} · Venezuela</span>
            </div>
            <h2 className="text-lg font-bold tracking-tight text-[var(--ps-text)] sm:text-xl">
              Bienvenido, {user.name}
            </h2>
            <p className="max-w-xl text-xs sm:text-sm text-[var(--ps-text-secondary)]">
              Gestiona cotizaciones, notas de entrega, cobranza y catálogo desde los accesos directos o el menú lateral.
            </p>
          </div>

          <div className="flex shrink-0 flex-col gap-1.5 rounded-xl border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] px-4 py-3 sm:min-w-60">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ps-text-secondary)]">
                <TrendingUp className="h-3.5 w-3.5 text-[var(--ps-green-700)]" aria-hidden="true" />
                Tasa BCV del día
              </span>
              <Badge
                variant={
                  !bcvIndicator.hasRate
                    ? "danger"
                    : bcvIndicator.isOutdated
                      ? "warning"
                      : "success"
                }
                hideDefaultIcon
              >
                {!bcvIndicator.hasRate
                  ? "Sin tasa"
                  : bcvIndicator.isOutdated
                    ? "Desactualizada"
                    : "Vigente"}
              </Badge>
            </div>
            <p className="text-xl font-bold tracking-tight text-[var(--ps-text)] ps-tabular sm:text-2xl">
              {bcvIndicator.formattedValue}
            </p>
            {bcvIndicator.effectiveDate ? (
              <p className="text-[11px] text-[var(--ps-text-secondary)]">
                Fecha valor: {formatDateVe(bcvIndicator.effectiveDate)}
              </p>
            ) : null}
          </div>
        </Card>

        <section aria-label="Accesos directos" className="space-y-2.5">
          <CardHeader>
            <CardTitle>Accesos directos</CardTitle>
            <CardDescription>
              Elige una sección para comenzar a trabajar
            </CardDescription>
          </CardHeader>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {QUICK_LINKS.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="group block rounded-[var(--ps-radius-xl)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-green-700)]"
                >
                  <Card
                    layer={1}
                    padding="sm"
                    className="flex h-full items-start justify-between gap-3 transition-transform duration-150 group-hover:-translate-y-0.5"
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${item.accent}`}
                      >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="space-y-1">
                        <p className="text-sm font-semibold text-[var(--ps-text)] group-hover:text-[var(--ps-green-700)]">
                          {item.title}
                        </p>
                        <p className="text-xs leading-relaxed text-[var(--ps-text-secondary)]">
                          {item.description}
                        </p>
                      </div>
                    </div>
                    <ArrowRight
                      className="mt-1 h-4 w-4 shrink-0 text-[var(--ps-text-secondary)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--ps-green-700)]"
                      aria-hidden="true"
                    />
                  </Card>
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </AppShell>
  );
}

// Pantalla inicial ligera de bienvenida, tasa BCV y accesos directos
export default function Home() {
  return (
    <React.Suspense fallback={<HomeWelcomeSkeleton />}>
      <AuthenticatedWelcome />
    </React.Suspense>
  );
}
