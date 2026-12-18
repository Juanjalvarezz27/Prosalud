"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  CircleDollarSign,
  Compass,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ReceiptText,
  RefreshCw,
  Tags,
  Users,
  X,
} from "lucide-react";
import { CompanySettingsModal } from "@/src/components/company/company-settings-modal";
import { Button, Modal } from "@/src/components/ui";
import { APP_NAV_ITEMS, NAV_SECTION_LABELS, type NavSection } from "@/src/config/navigation";
import { cn } from "@/src/lib/cn";
import { notify } from "@/src/lib/notify";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";

export interface AppShellProps {
  title: string;
  subtitle?: string;
  badgeText?: string;
  headerActions?: React.ReactNode;
  bcvIndicator?: BcvIndicatorData;
  userName?: string;
  userRole?: "admin" | "trabajador";
  children: React.ReactNode;
}

function isRouteActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/productos" && pathname.startsWith("/productos/categorias")) {
    return false;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function PageTitleIcon({ pathname }: { pathname: string }) {
  const props = {
    className: "h-5 w-5 sm:h-6 sm:w-6",
    "aria-hidden": true as const,
  };
  if (pathname === "/") return <LayoutDashboard {...props} />;
  if (pathname === "/cotizaciones" || pathname.startsWith("/cotizaciones/")) {
    return <FileText {...props} />;
  }
  if (pathname === "/notas" || pathname.startsWith("/notas/")) {
    return <FileText {...props} />;
  }
  if (pathname === "/cobranza" || pathname.startsWith("/cobranza/")) {
    return <CircleDollarSign {...props} />;
  }
  if (pathname === "/facturacion" || pathname.startsWith("/facturacion/")) {
    return <ReceiptText {...props} />;
  }
  if (pathname === "/productos/categorias") return <Tags {...props} />;
  if (pathname === "/productos/importar") return <FileSpreadsheet {...props} />;
  if (pathname === "/productos" || pathname.startsWith("/productos/")) {
    return <Package {...props} />;
  }
  if (pathname === "/usuarios") return <Users {...props} />;
  return <Compass {...props} />;
}

// Estructura responsive global: sidebar flotante en escritorio y navbar superior con menú hamburguesa en móvil
export function AppShell({
  title,
  subtitle,
  badgeText,
  headerActions,
  bcvIndicator,
  userName,
  userRole = "admin",
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [loggingOut, setLoggingOut] = React.useState(false);
  const ssrBcvKey = `${bcvIndicator?.hasRate ?? ""}|${bcvIndicator?.value ?? ""}|${bcvIndicator?.effectiveDate ?? ""}|${bcvIndicator?.isOutdated ?? ""}`;
  const [clientOverride, setClientOverride] = React.useState<{
    ssrKey: string;
    indicator: BcvIndicatorData;
  } | null>(null);
  const [retryingBcv, setRetryingBcv] = React.useState(false);
  const [manualBcvOpen, setManualBcvOpen] = React.useState(false);
  const [companyOpen, setCompanyOpen] = React.useState(false);
  const [manualBcvValue, setManualBcvValue] = React.useState("");
  const [savingManualBcv, setSavingManualBcv] = React.useState(false);
  const [confirmVariationMessage, setConfirmVariationMessage] = React.useState<string | null>(null);
  const lastAutoSyncCheckRef = React.useRef<number>(0);
  const mainRef = React.useRef<HTMLElement | null>(null);

  const indicator =
    clientOverride && clientOverride.ssrKey === ssrBcvKey
      ? clientOverride.indicator
      : (bcvIndicator ?? clientOverride?.indicator ?? null);

  const setClientIndicator = React.useCallback(
    (next: BcvIndicatorData) => {
      setClientOverride({ ssrKey: ssrBcvKey, indicator: next });
    },
    [ssrBcvKey]
  );

  const indicatorRef = React.useRef(indicator);
  React.useEffect(() => {
    indicatorRef.current = indicator;
  }, [indicator]);

  const hasBcvProp = Boolean(bcvIndicator);
  const indicatorNeedsSync = Boolean(
    bcvIndicator && (!bcvIndicator.hasRate || bcvIndicator.isOutdated)
  );

  // Refresco controlado de tasa BCV (solo cuando está desactualizada/ausente o cada 30 min)
  React.useEffect(() => {
    if (!hasBcvProp) return;

    const controller = new AbortController();
    const MIN_CLIENT_CHECK_INTERVAL_MS = 15 * 60 * 1000;
    const PERIODIC_CHECK_MS = 30 * 60 * 1000;

    if (lastAutoSyncCheckRef.current === 0) {
      lastAutoSyncCheckRef.current = Date.now();
    }

    async function syncBcvAutomatically(forceImmediate = false) {
      if (controller.signal.aborted) return;
      const prev = indicatorRef.current;
      const isCurrentlyStale = !prev?.hasRate || prev.isOutdated;
      const now = Date.now();
      if (
        !forceImmediate &&
        !isCurrentlyStale &&
        now - lastAutoSyncCheckRef.current < MIN_CLIENT_CHECK_INTERVAL_MS
      ) {
        return;
      }
      if (!forceImmediate && now - lastAutoSyncCheckRef.current < 2 * 60 * 1000) {
        return;
      }

      try {
        const res = await fetch("/api/bcv/active", {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok || controller.signal.aborted) return;

        lastAutoSyncCheckRef.current = Date.now();
        const data = (await res.json().catch(() => null)) as {
          indicator?: BcvIndicatorData;
        } | null;

        if (!data?.indicator || controller.signal.aborted) return;

        const next = data.indicator;
        setClientIndicator(next);

        const changed =
          !prev ||
          next.value !== prev.value ||
          next.effectiveDate !== prev.effectiveDate ||
          next.isOutdated !== prev.isOutdated ||
          next.hasRate !== prev.hasRate;

        if (changed) {
          router.refresh();
        }
      } catch {
        // Falla silenciosa en segundo plano: se sigue operando con la última tasa válida
      }
    }

    if (indicatorNeedsSync) {
      void syncBcvAutomatically(true);
    }

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void syncBcvAutomatically(false);
      }
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void syncBcvAutomatically(false);
      }
    }, PERIODIC_CHECK_MS);

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      controller.abort();
      window.clearInterval(intervalId);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [hasBcvProp, ssrBcvKey, indicatorNeedsSync, router, setClientIndicator]);

  // El scroll vive dentro de <main>, así que cada cambio de ruta debe volver arriba
  React.useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
    // En mobile el scroll vive en la ventana (no en <main>)
    window.scrollTo({ top: 0 });
  }, [pathname]);

  async function handleRetryBcv() {
    if (retryingBcv) return;
    setRetryingBcv(true);
    try {
      const res = await fetch("/api/bcv/active", { method: "POST" });
      const data = (await res.json().catch(() => null)) as {
        indicator?: BcvIndicatorData;
        syncError?: string | null;
      } | null;

      if (data?.indicator) {
        setClientIndicator(data.indicator);
      }

      if (res.ok && data?.indicator && !data.indicator.isOutdated) {
        notify.success(`Tasa BCV actualizada: ${data.indicator.formattedValue}`);
        router.refresh();
      } else {
        notify.warning(
          data?.syncError ??
            "Las fuentes automáticas no devolvieron una tasa vigente para hoy."
        );
      }
    } catch {
      notify.error("No se pudo consultar la tasa BCV en este momento.");
    } finally {
      setRetryingBcv(false);
    }
  }

  async function handleSaveManualBcv(confirmVariation = false) {
    const trimmed = manualBcvValue.trim();
    if (!trimmed || savingManualBcv) return;
    setSavingManualBcv(true);

    try {
      const res = await fetch("/api/bcv/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          value: trimmed,
          confirmLargeVariation: confirmVariation,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        indicator?: BcvIndicatorData;
        requiresConfirmation?: boolean;
        error?: string;
      } | null;

      if (res.status === 409 && data?.requiresConfirmation) {
        setConfirmVariationMessage(
          data.error ?? "La variación supera el 35%. Confirma si deseas aplicarla."
        );
        return;
      }

      if (!res.ok) {
        notify.error(data?.error ?? "No se pudo guardar la tasa manual.");
        return;
      }

      if (data?.indicator) {
        setClientIndicator(data.indicator);
      }
      notify.success("Tasa BCV manual guardada.");
      setManualBcvOpen(false);
      setManualBcvValue("");
      setConfirmVariationMessage(null);
      router.refresh();
    } catch {
      notify.error("Error de conexión al guardar la tasa manual.");
    } finally {
      setSavingManualBcv(false);
    }
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      notify.success("Sesión cerrada");
      setMenuOpen(false);
      router.replace("/login");
      router.refresh();
    } catch {
      notify.error("No pudimos cerrar sesión. Intenta de nuevo.");
    } finally {
      setLoggingOut(false);
    }
  }

  const visibleItems = React.useMemo(
    () => APP_NAV_ITEMS.filter((item) => !item.adminOnly || userRole === "admin"),
    [userRole]
  );

  const groupedItems = React.useMemo(() => {
    const sections: NavSection[] = ["general", "operaciones", "gestion"];
    return sections
      .map((section) => ({
        section,
        label: NAV_SECTION_LABELS[section],
        items: visibleItems.filter((item) => item.section === section),
      }))
      .filter((group) => group.items.length > 0);
  }, [visibleItems]);

  React.useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  return (
    <div className="fiscal-no-print ps-canvas flex min-h-dvh w-full flex-col lg:h-dvh lg:overflow-hidden">
      <div className="flex min-h-0 w-full flex-1 gap-4 p-3 sm:p-4">
        {/* Barra lateral flotante en escritorio (Capa 3 · Vidrio esmerilado) */}
        <aside className="ps-layer-3 hidden h-full w-60 shrink-0 flex-col justify-between gap-2.5 rounded-[var(--ps-radius-xl)] p-3 lg:flex">
          <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-0.5">
            <Link
              href="/"
              className="ps-pressable flex items-center justify-center rounded-[var(--ps-radius-md)] border border-white bg-white/90 px-2.5 py-2 shadow-xs"
            >
              <Image
                src="/logo.png"
                alt="ProSalud Servicios Integrales"
                width={634}
                height={184}
                priority
                unoptimized
                className="h-8 w-auto object-contain"
              />
            </Link>

            <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white/75 px-2.5 py-1.5">
              <p className="truncate text-xs font-semibold text-[var(--ps-text)]">
                {userName ?? "Usuario"}
              </p>
              <p className="text-[11px] text-[var(--ps-text-secondary)]">
                {userRole === "admin" ? "Administrador" : "Trabajador"}
              </p>
            </div>

            <nav aria-label="Navegación principal" className="space-y-3">
              {groupedItems.map((group) => (
                <div key={group.section} className="space-y-0.5">
                  <p className="px-2.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--ps-text-secondary)]/70">
                    {group.label}
                  </p>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    if (item.action === "company") {
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setCompanyOpen(true)}
                          aria-haspopup="dialog"
                          aria-expanded={companyOpen}
                          className={cn(
                            "ps-pressable flex w-full cursor-pointer items-center justify-between rounded-[var(--ps-radius-sm)] px-2.5 py-1.5 text-left text-[13px] transition",
                            companyOpen
                              ? "bg-[var(--ps-teal-soft)] font-semibold text-[var(--ps-teal-800)]"
                              : "font-medium text-[var(--ps-text-secondary)] hover:bg-slate-100/80 hover:text-[var(--ps-text)]"
                          )}
                        >
                          <span className="flex items-center gap-2.5 truncate">
                            <Icon
                              className={cn(
                                "h-4 w-4 shrink-0",
                                companyOpen ? "text-[var(--ps-teal-700)]" : "text-[var(--ps-text-secondary)]/80"
                              )}
                              aria-hidden="true"
                            />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {companyOpen && (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--ps-teal-700)]" />
                          )}
                        </button>
                      );
                    }

                    const href = item.href ?? "/";
                    const active = isRouteActive(pathname, href);
                    return (
                      <Link
                        key={item.id}
                        href={href}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "ps-pressable flex items-center justify-between rounded-[var(--ps-radius-sm)] px-2.5 py-1.5 text-[13px] transition",
                          active
                            ? "bg-[var(--ps-teal-soft)] font-semibold text-[var(--ps-teal-800)]"
                            : "font-medium text-[var(--ps-text-secondary)] hover:bg-slate-100/80 hover:text-[var(--ps-text)]"
                        )}
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          <Icon
                            className={cn(
                              "h-4 w-4 shrink-0",
                              active ? "text-[var(--ps-teal-700)]" : "text-[var(--ps-text-secondary)]/80"
                            )}
                            aria-hidden="true"
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {active && (
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--ps-teal-700)]" />
                        )}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>
          </div>

          {/* Sesión en escritorio */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="ps-pressable flex min-h-9 w-full cursor-pointer items-center justify-between rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white/80 px-3 py-1.5 text-xs font-semibold text-[var(--ps-text-secondary)] hover:bg-[var(--ps-danger-bg)] hover:text-[var(--ps-danger-text)] disabled:opacity-60"
            >
              <span>{loggingOut ? "Saliendo…" : "Cerrar sesión"}</span>
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </aside>

        {/* Área de contenido principal a ancho completo */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
          {/* Barra compacta solo para móvil/tablet: el encabezado con el título se desplaza con el contenido */}
          <header className="ps-layer-3 z-20 flex shrink-0 items-center justify-between gap-3 rounded-[var(--ps-radius-lg)] px-3 py-2.5 lg:hidden">
            {/* Botón hamburguesa arriba en móvil/tablet */}
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Abrir menú de navegación"
              aria-expanded={menuOpen}
              className="ps-pressable flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-[var(--ps-radius-sm)] border border-[var(--ps-border)] bg-white text-[var(--ps-text)] shadow-xs hover:bg-[var(--ps-surface-subtle)]"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <Link
              href="/"
              className="flex h-10 items-center justify-center rounded-[var(--ps-radius-sm)] px-2 py-1"
            >
              <Image
                src="/logo.png"
                alt="Logo ProSalud"
                width={634}
                height={184}
                priority
                unoptimized
                className="h-7 w-auto object-contain"
              />
            </Link>
          </header>

          <main
            ref={mainRef}
            className="ps-scrollbar-subtle flex min-h-0 min-w-0 flex-1 flex-col pr-1.5 sm:pr-2 lg:overflow-y-auto lg:overscroll-contain"
          >
            <div
              key={pathname}
              className="ps-route-enter flex min-w-0 flex-1 flex-col gap-4 pb-6"
            >
              {/* Título de la página: encabezado limpio sin caja pesada para reducir ruido visual */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--ps-border)] pb-3.5 pt-0.5 sm:gap-3">
                <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--ps-radius-sm)] border border-[var(--ps-teal-border)] bg-white/80 text-[var(--ps-teal-700)] shadow-xs sm:h-10 sm:w-10">
                    <PageTitleIcon
                      pathname={pathname}
                    />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h1 className="truncate text-lg font-bold leading-tight tracking-tight text-[var(--ps-text)] sm:text-xl">
                        {title}
                      </h1>
                      {badgeText && (
                        <span className="hidden rounded-full border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ps-green-800)] sm:inline-flex">
                          {badgeText}
                        </span>
                      )}
                    </div>
                    {subtitle && (
                      <p className="hidden truncate pt-0.5 text-xs text-[var(--ps-text-secondary)] sm:block sm:text-[13px]">
                        {subtitle}
                      </p>
                    )}
                  </div>
                </div>

                {headerActions ? (
                  <div className="flex items-center justify-end gap-2 has-[>div]:w-full has-[>div]:[&>div]:grid has-[>div]:[&>div]:w-full has-[>div]:[&>div]:grid-cols-2 has-[>div]:[&>div]:gap-2 has-[>div]:[&>div>*]:w-full has-[>div]:[&>div_button]:w-full has-[>div]:[&>div>*:last-child:nth-child(odd)]:col-span-2 sm:w-auto sm:has-[>div]:w-auto sm:has-[>div]:[&>div]:flex sm:has-[>div]:[&>div]:w-auto sm:has-[>div]:[&>div>*]:w-auto sm:has-[>div]:[&>div_button]:w-auto">
                    {headerActions}
                  </div>
                ) : null}
              </div>

              {indicator && (!indicator.hasRate || indicator.isOutdated) && (
                <div
                  role="alert"
                  className={cn(
                    "flex flex-col gap-3 rounded-[var(--ps-radius-lg)] border p-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-3.5",
                    !indicator.hasRate
                      ? "border-[var(--ps-danger-border)] bg-[var(--ps-danger-bg)] text-[var(--ps-danger-text)]"
                      : "border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)] text-[var(--ps-warn-text)]"
                  )}
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <div className="text-xs sm:text-sm">
                      {!indicator.hasRate ? (
                        <p>
                          <span className="font-semibold">Sin tasa BCV registrada.</span>{" "}
                          No hay tasa disponible para la fecha valor{" "}
                          <span className="font-semibold ps-tabular">
                            {indicator.formattedTargetDate}
                          </span>
                          .
                        </p>
                      ) : (
                        <p>
                          <span className="font-semibold">Tasa BCV desactualizada:</span>{" "}
                          no hay tasa registrada para la fecha valor{" "}
                          <span className="font-semibold ps-tabular">
                            {indicator.formattedTargetDate}
                          </span>
                          . Se opera con la última tasa válida (
                          <span className="font-semibold ps-tabular">
                            {indicator.formattedValue}
                          </span>
                          , del {indicator.formattedDate} · {indicator.sourceLabel}).
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRetryBcv}
                      disabled={retryingBcv}
                      className="ps-pressable inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-current/25 bg-white/85 px-3 text-xs font-semibold text-[var(--ps-text)] shadow-xs hover:bg-white disabled:opacity-60"
                    >
                      <RefreshCw
                        className={cn("h-3.5 w-3.5", retryingBcv && "animate-spin")}
                        aria-hidden="true"
                      />
                      <span>{retryingBcv ? "Actualizando…" : "Reintentar"}</span>
                    </button>
                    {userRole === "admin" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmVariationMessage(null);
                          setManualBcvOpen(true);
                        }}
                        className="ps-pressable inline-flex min-h-9 cursor-pointer items-center rounded-full bg-white px-3 text-xs font-semibold text-[var(--ps-text)] shadow-xs hover:bg-[var(--ps-surface-subtle)]"
                      >
                        Fijar manual
                      </button>
                    ) : null}
                  </div>
                </div>
              )}
              {children}
            </div>
          </main>
        </div>
      </div>

      {/* Menú lateral desplegable (Drawer) para móvil y tablet */}
      <div
        className={cn(
          "fixed inset-0 z-50 flex bg-[#0f1d24]/45 backdrop-blur-sm transition-opacity duration-300 ease-out lg:hidden",
          menuOpen
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none opacity-0"
        )}
        role="dialog"
        aria-modal="true"
        aria-hidden={!menuOpen}
        aria-label="Menú de navegación"
        onClick={() => setMenuOpen(false)}
      >
        <div
          className={cn(
            "ps-layer-modal flex h-full w-72 max-w-[84vw] flex-col justify-between rounded-r-[var(--ps-radius-xl)] bg-white/95 p-4 backdrop-blur-xl transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
            menuOpen ? "translate-x-0" : "-translate-x-full"
          )}
          onClick={(e) => e.stopPropagation()}
        >
            <div className="space-y-5 overflow-y-auto">
              <div className="flex items-center justify-between gap-2">
                <Link
                  href="/"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center"
                >
                  <div className="flex h-10 items-center justify-center rounded-[var(--ps-radius-sm)] border border-[var(--ps-border)] bg-white px-2.5 py-1">
                    <Image
                      src="/logo.png"
                      alt="ProSalud Servicios Integrales"
                      width={634}
                      height={184}
                      unoptimized
                      className="h-full w-auto object-contain"
                    />
                  </div>
                </Link>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  aria-label="Cerrar menú"
                  className="ps-pressable flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[var(--ps-muted-bg)] text-[var(--ps-text-secondary)] hover:text-[var(--ps-text)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <nav aria-label="Menú móvil" className="space-y-4">
                {groupedItems.map((group) => (
                  <div key={group.section} className="space-y-1">
                    <p className="px-3.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--ps-text-secondary)]/70">
                      {group.label}
                    </p>
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      if (item.action === "company") {
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setMenuOpen(false);
                              setCompanyOpen(true);
                            }}
                            aria-haspopup="dialog"
                            aria-expanded={companyOpen}
                            className={cn(
                              "ps-pressable flex min-h-10 w-full cursor-pointer items-center justify-between rounded-[var(--ps-radius-sm)] px-3.5 py-2 text-left text-sm transition",
                              companyOpen
                                ? "bg-[var(--ps-teal-soft)] font-semibold text-[var(--ps-teal-800)]"
                                : "font-medium text-[var(--ps-text-secondary)] hover:bg-[var(--ps-surface-subtle)] hover:text-[var(--ps-text)]"
                            )}
                          >
                            <span className="flex items-center gap-3">
                              <Icon
                                className={cn(
                                  "h-4 w-4 shrink-0",
                                  companyOpen ? "text-[var(--ps-teal-700)]" : "text-[var(--ps-text-secondary)]/80"
                                )}
                                aria-hidden="true"
                              />
                              <span>{item.label}</span>
                            </span>
                            {companyOpen && (
                              <span className="h-1.5 w-1.5 rounded-full bg-[var(--ps-teal-700)]" />
                            )}
                          </button>
                        );
                      }

                      const href = item.href ?? "/";
                      const active = isRouteActive(pathname, href);
                      return (
                        <Link
                          key={item.id}
                          href={href}
                          onClick={() => setMenuOpen(false)}
                          aria-current={active ? "page" : undefined}
                          className={cn(
                            "ps-pressable flex min-h-10 items-center justify-between rounded-[var(--ps-radius-sm)] px-3.5 py-2 text-sm transition",
                            active
                              ? "bg-[var(--ps-teal-soft)] font-semibold text-[var(--ps-teal-800)]"
                              : "font-medium text-[var(--ps-text-secondary)] hover:bg-[var(--ps-surface-subtle)] hover:text-[var(--ps-text)]"
                          )}
                        >
                          <span className="flex items-center gap-3">
                            <Icon
                              className={cn(
                                "h-4 w-4 shrink-0",
                                active ? "text-[var(--ps-teal-700)]" : "text-[var(--ps-text-secondary)]/80"
                              )}
                              aria-hidden="true"
                            />
                            <span>{item.label}</span>
                          </span>
                          {active && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[var(--ps-teal-700)]" />
                          )}
                        </Link>
                      );
                    })}
                  </div>
                ))}
              </nav>
            </div>

            <div className="shrink-0">
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="ps-pressable flex min-h-11 w-full cursor-pointer items-center justify-between rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] px-3.5 py-2 text-left text-sm font-medium text-[var(--ps-text)] hover:bg-[var(--ps-danger-bg)] hover:text-[var(--ps-danger-text)] disabled:opacity-60"
              >
                <span>
                  {loggingOut ? "Saliendo…" : "Cerrar sesión"}
                </span>
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
        </div>
      </div>

      {userRole === "admin" ? (
        <>
        <Modal
          open={manualBcvOpen}
          onClose={() => {
            if (!savingManualBcv) setManualBcvOpen(false);
          }}
          title="Fijar tasa BCV manual"
          description="Usa esta opción solo si la sincronización automática falla."
          titleIcon={<CircleDollarSign className="h-5 w-5" aria-hidden="true" />}
          size="sm"
          footer={
            <>
              <Button
                size="sm"
                variant="secondary"
                disabled={savingManualBcv}
                onClick={() => setManualBcvOpen(false)}
              >
                Cancelar
              </Button>
              {confirmVariationMessage ? (
                <Button
                  size="sm"
                  variant="danger"
                  disabled={savingManualBcv}
                  onClick={() => void handleSaveManualBcv(true)}
                >
                  {savingManualBcv ? "Guardando…" : "Confirmar variación"}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={savingManualBcv || !manualBcvValue.trim()}
                  onClick={() => void handleSaveManualBcv(false)}
                >
                  {savingManualBcv ? "Guardando…" : "Guardar tasa"}
                </Button>
              )}
            </>
          }
        >
          <div className="space-y-3">
            <label className="block space-y-1.5">
              <span className="block text-xs font-semibold text-[var(--ps-text)]">
                Tasa BCV (Bs por $ · hasta 8 decimales)
              </span>
              <input
                type="text"
                inputMode="decimal"
                placeholder="Ej. 52,4500"
                value={manualBcvValue}
                onChange={(e) => {
                  setManualBcvValue(e.target.value);
                  setConfirmVariationMessage(null);
                }}
                className="h-10 w-full rounded-lg border border-[var(--ps-border)] bg-white px-3 text-sm font-semibold tabular-nums text-[var(--ps-text)] focus:border-[var(--ps-teal-700)] focus:outline-none"
              />
            </label>
            {confirmVariationMessage ? (
              <p role="alert" className="text-xs font-medium text-[var(--ps-warn-text)]">
                {confirmVariationMessage}
              </p>
            ) : null}
          </div>
        </Modal>
        <CompanySettingsModal
          open={companyOpen}
          onClose={() => setCompanyOpen(false)}
        />
        </>
      ) : null}
    </div>
  );
}
