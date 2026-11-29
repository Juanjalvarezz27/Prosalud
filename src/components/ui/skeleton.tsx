import * as React from "react";
import { cn } from "@/src/lib/cn";

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  rounded?: "sm" | "md" | "lg" | "full";
}

const ROUNDED_CLASSES = {
  sm: "rounded-md",
  md: "rounded-[var(--ps-radius-sm)]",
  lg: "rounded-[var(--ps-radius-md)]",
  full: "rounded-full",
};

// Bloque base de carga con animación shimmer (sin spinners)
export function Skeleton({ rounded = "full", className, ...props }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn("ps-skeleton", ROUNDED_CLASSES[rounded], className)}
      {...props}
    />
  );
}

// Líneas de texto simuladas con anchos escalonados
export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("space-y-2", className)}>
      {Array.from({ length: lines }).map((_, idx) => (
        <Skeleton
          key={idx}
          className={cn("h-3.5", idx === lines - 1 ? "w-2/3" : "w-full")}
        />
      ))}
    </div>
  );
}

export function SkeletonField({
  className,
  labelClassName = "w-24",
  controlClassName = "h-11",
}: {
  className?: string;
  labelClassName?: string;
  controlClassName?: string;
}) {
  return (
    <div aria-hidden="true" className={cn("space-y-1.5", className)}>
      <Skeleton className={cn("h-3", labelClassName)} />
      <Skeleton rounded="lg" className={cn("w-full", controlClassName)} />
    </div>
  );
}

// Tarjeta genérica de carga imitando contenido real
export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("ps-layer-1 rounded-[var(--ps-radius-xl)] p-4 sm:p-5 space-y-3", className)}
    >
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-6 w-20" />
      </div>
      <Skeleton className="h-5 w-3/4" />
      <SkeletonText lines={2} />
    </div>
  );
}

// Indicador/KPI en carga para paneles de métricas
export function SkeletonStat({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("ps-layer-1 rounded-[var(--ps-radius-lg)] p-5 space-y-2.5", className)}
    >
      <Skeleton className="h-3.5 w-28" />
      <Skeleton className="h-8 w-36" />
      <Skeleton className="h-3 w-40" />
    </div>
  );
}

// Fila de tabla en carga para escritorios
export function SkeletonTableRow({ columns = 4 }: { columns?: number }) {
  return (
    <tr aria-hidden="true" className="border-t border-[var(--ps-border)]">
      {Array.from({ length: columns }).map((_, idx) => (
        <td key={idx} className="px-4 py-3.5">
          <Skeleton className={cn("h-4", idx === 0 ? "w-24" : idx === columns - 1 ? "ml-auto w-20" : "w-full max-w-[180px]")} />
        </td>
      ))}
    </tr>
  );
}

export type SkeletonTableVariant =
  | "product"
  | "category"
  | "user"
  | "audit"
  | "rate";

function SkeletonVariantRow({ variant }: { variant: SkeletonTableVariant }) {
  const cells: Record<SkeletonTableVariant, React.ReactNode[]> = {
    product: [
      <div key="product" className="space-y-1.5">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-3 w-20" />
      </div>,
      <Skeleton key="price-usd" className="ml-auto h-4 w-16" />,
      <Skeleton key="price-ref" className="ml-auto h-4 w-20" />,
      <Skeleton key="status" rounded="full" className="h-6 w-24" />,
    ],
    category: [
      <Skeleton key="name" className="h-4 w-32" />,
      <Skeleton key="count" className="h-4 w-16" />,
      <Skeleton key="status" rounded="full" className="h-6 w-20" />,
      <div key="actions" className="ml-auto flex justify-end gap-2">
        <Skeleton rounded="full" className="h-8 w-8" />
        <Skeleton rounded="full" className="h-8 w-8" />
      </div>,
    ],
    user: [
      <div key="user" className="space-y-1.5">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-3 w-40" />
      </div>,
      <Skeleton key="role" rounded="full" className="h-6 w-24" />,
      <Skeleton key="status" rounded="full" className="h-6 w-20" />,
      <Skeleton key="date" className="h-4 w-24" />,
      <div key="actions" className="ml-auto flex justify-end gap-2">
        <Skeleton rounded="full" className="h-8 w-8" />
        <Skeleton rounded="full" className="h-8 w-8" />
      </div>,
    ],
    audit: [
      <Skeleton key="date" className="h-4 w-28" />,
      <Skeleton key="action" rounded="full" className="h-6 w-28" />,
      <Skeleton key="actor" className="h-4 w-28" />,
      <div key="detail" className="space-y-1.5">
        <Skeleton className="h-4 w-52" />
        <Skeleton className="h-3 w-32" />
      </div>,
    ],
    rate: [
      <Skeleton key="value" className="ml-auto h-4 w-20" />,
      <Skeleton key="effective-date" className="h-4 w-24" />,
      <Skeleton key="source" rounded="full" className="h-6 w-24" />,
      <Skeleton key="author" className="h-4 w-28" />,
      <Skeleton key="created-date" className="h-4 w-28" />,
    ],
  };

  return (
    <tr aria-hidden="true" className="border-t border-[var(--ps-border)]">
      {cells[variant].map((cell, index) => (
        <td
          key={index}
          className={cn(
            "px-4 py-4",
            (variant === "product" && (index === 1 || index === 2)) ||
              (variant === "rate" && index === 0)
              ? "text-right"
              : ""
          )}
        >
          {cell}
        </td>
      ))}
    </tr>
  );
}

function SkeletonMobileCard({ variant }: { variant: SkeletonTableVariant }) {
  if (variant === "product") {
    return (
      <div aria-hidden="true" className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white p-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-2/5" />
          </div>
          <Skeleton rounded="full" className="h-6 w-20 shrink-0" />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--ps-border)] pt-2.5">
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-3.5 w-20" />
          </div>
          <div className="flex flex-col items-end space-y-1.5">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-3.5 w-16" />
          </div>
        </div>
      </div>
    );
  }

  if (variant === "category") {
    return (
      <div aria-hidden="true" className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white p-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-20" />
          </div>
          <Skeleton rounded="full" className="h-6 w-20" />
        </div>
        <div className="mt-3 flex justify-end gap-2 border-t border-[var(--ps-border)] pt-2.5">
          <Skeleton rounded="full" className="h-8 w-20" />
          <Skeleton rounded="full" className="h-8 w-24" />
        </div>
      </div>
    );
  }

  if (variant === "user") {
    return (
      <div aria-hidden="true" className="ps-layer-1 space-y-3 rounded-[var(--ps-radius-lg)] p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-44" />
          </div>
          <Skeleton rounded="full" className="h-6 w-16 shrink-0" />
        </div>
        <div className="flex items-center justify-between border-t border-[var(--ps-border)] pt-3">
          <div className="space-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-3 w-24" />
          </div>
          <div className="flex gap-2">
            <Skeleton rounded="full" className="h-8 w-8" />
            <Skeleton rounded="full" className="h-8 w-8" />
          </div>
        </div>
      </div>
    );
  }

  if (variant === "audit") {
    return (
      <div aria-hidden="true" className="ps-layer-1 space-y-2 rounded-[var(--ps-radius-lg)] p-4">
        <div className="flex items-center justify-between gap-2">
          <Skeleton rounded="full" className="h-6 w-24" />
          <Skeleton className="h-3 w-28" />
        </div>
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-3 w-32" />
      </div>
    );
  }

  const fieldWidths = ["w-24", "w-28", "w-20", "w-32", "w-28"];

  return (
    <div aria-hidden="true" className="ps-layer-1 space-y-3 rounded-[var(--ps-radius-lg)] p-4">
      {fieldWidths.map((width, index) => (
        <div key={index} className="flex items-center justify-between gap-3">
          <Skeleton className="h-3 w-24" />
          <Skeleton
            rounded={index === 2 ? "full" : "md"}
            className={cn(index === 2 ? "h-6" : "h-4", width)}
          />
        </div>
      ))}
    </div>
  );
}

// Listado completo en carga (tabla en escritorio y tarjetas en móvil)
export function SkeletonTable({
  rows = 4,
  columns = 4,
  variant,
  className,
}: {
  rows?: number;
  columns?: number;
  variant?: SkeletonTableVariant;
  className?: string;
}) {
  const headerWidths: Record<SkeletonTableVariant, string[]> = {
    product: ["w-20", "w-20", "w-28", "w-16"],
    category: ["w-20", "w-20", "w-16", "w-16"],
    user: ["w-20", "w-12", "w-16", "w-24", "w-20"],
    audit: ["w-24", "w-16", "w-20", "w-20"],
    rate: ["w-20", "w-20", "w-16", "w-16", "w-24"],
  };
  const widths = variant ? headerWidths[variant] : [];

  return (
    <div aria-busy="true" aria-label="Cargando listado" className={className}>
      <div className="hidden overflow-hidden rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white md:block">
        <table className="w-full border-collapse">
          <thead className="bg-[var(--ps-surface-subtle)]">
            <tr>
              {Array.from({ length: columns }).map((_, idx) => (
                <th key={idx} className="px-4 py-3 text-left">
                <Skeleton className={`h-3.5 ${widths[idx] ?? "w-20"}`} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }).map((_, idx) => (
              variant ? (
                <SkeletonVariantRow key={idx} variant={variant} />
              ) : (
                <SkeletonTableRow key={idx} columns={columns} />
              )
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid grid-cols-1 gap-3 md:hidden">
        {Array.from({ length: Math.min(rows, 3) }).map((_, idx) => (
          variant ? (
            <SkeletonMobileCard key={idx} variant={variant} />
          ) : (
            <SkeletonCard key={idx} />
          )
        ))}
      </div>
    </div>
  );
}

export function SkeletonPagination() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3 border-t border-[var(--ps-border)] pt-4 sm:flex-row sm:items-center sm:justify-between">
      <Skeleton className="h-3.5 w-40" />
      <div className="flex items-center gap-2">
        <Skeleton rounded="lg" className="h-9 w-20" />
        <Skeleton rounded="lg" className="h-9 w-9" />
        <Skeleton rounded="lg" className="h-9 w-9" />
        <Skeleton rounded="lg" className="h-9 w-20" />
      </div>
    </div>
  );
}

// Formulario en carga (campos y botón de envío)
export function SkeletonForm({ fields = 3, className }: { fields?: number; className?: string }) {
  return (
    <div
      aria-busy="true"
      aria-label="Cargando formulario"
      className={cn("ps-layer-1 rounded-[var(--ps-radius-xl)] p-5 space-y-4", className)}
    >
      {Array.from({ length: fields }).map((_, idx) => (
        <div key={idx} className="space-y-1.5">
          <Skeleton className="h-3 w-28" />
          <Skeleton rounded="lg" className="h-11 w-full" />
        </div>
      ))}
      <div className="flex justify-end pt-2">
        <Skeleton className="h-11 w-36" />
      </div>
    </div>
  );
}

// Gráfico de barras simulado para estadísticas
export function SkeletonChart({ className }: { className?: string }) {
  const heights = ["h-16", "h-28", "h-20", "h-36", "h-24", "h-32"];
  return (
    <div
      aria-busy="true"
      aria-label="Cargando gráfico"
      className={cn("ps-layer-1 rounded-[var(--ps-radius-xl)] p-5 space-y-4", className)}
    >
      <div className="flex items-center justify-between">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-4 w-20" />
      </div>
      <div className="flex h-40 items-end justify-between gap-3 pt-2">
        {heights.map((height, idx) => (
          <Skeleton key={idx} rounded="md" className={cn("flex-1", height)} />
        ))}
      </div>
    </div>
  );
}
