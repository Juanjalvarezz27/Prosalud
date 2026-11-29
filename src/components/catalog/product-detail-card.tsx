"use client";

import {
  CalendarDays,
  CircleDollarSign,
  Package,
  Pencil,
  Power,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { Badge, Button, Skeleton } from "@/src/components/ui";
import { formatDateTimeVe } from "@/src/lib/dates";
import {
  getPriceStatusLabel,
  getPriceStatusVariant,
} from "@/src/lib/catalog/labels";
import type { ProductBsEquivalent } from "@/src/lib/catalog/pricing";
import type { ProductDetailItem } from "@/src/lib/catalog/queries";

export interface ProductDetailBcvInfo {
  hasRate: boolean;
  formattedValue: string;
  effectiveDate: string | null;
}

export interface ProductDetailContentProps {
  product: ProductDetailItem;
  pricing: ProductBsEquivalent;
  bcvIndicator: ProductDetailBcvInfo;
  canManage?: boolean;
  toggling?: boolean;
  deleting?: boolean;
  onEdit: () => void;
  onToggleStatus: () => void;
  onDelete: () => void;
}

export function ProductDetailSkeleton({
  canManage = false,
}: {
  canManage?: boolean;
}) {
  return (
    <div
      aria-busy="true"
      aria-label="Cargando detalle del producto"
      className="space-y-7"
    >
      <section className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/45 p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton rounded="full" className="h-8 w-28" />
              <Skeleton rounded="full" className="h-7 w-20" />
            </div>
            <Skeleton className="h-8 w-3/4 max-w-md sm:h-9" />
          </div>
          <div className="flex flex-col gap-2 sm:items-end">
            <Skeleton className="h-3 w-24" />
            <Skeleton rounded="full" className="h-6 w-24" />
          </div>
        </div>
      </section>

      <section className="space-y-3.5">
        <div className="space-y-2">
          <div className="flex items-center gap-2.5">
            <Skeleton rounded="lg" className="h-8 w-8" />
            <Skeleton className="h-5 w-44" />
          </div>
          <Skeleton className="h-3.5 w-72 max-w-full" />
        </div>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          {["w-24", "w-28", "w-36"].map((labelWidth, idx) => (
            <div
              key={idx}
              className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-5 shadow-xs"
            >
              <Skeleton className={`h-3.5 ${labelWidth}`} />
              <Skeleton className="mt-4 h-8 w-32" />
              <Skeleton className="mt-3 h-3.5 w-full max-w-48" />
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3.5">
        <div className="space-y-2">
          <div className="flex items-center gap-2.5">
            <Skeleton rounded="lg" className="h-8 w-8" />
            <Skeleton className="h-5 w-48" />
          </div>
          <Skeleton className="h-3.5 w-64 max-w-full" />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-4"
            >
              <Skeleton className="h-3.5 w-32" />
              <Skeleton className="mt-2 h-5 w-40" />
            </div>
          ))}
        </div>
      </section>

      {canManage ? (
        <section className="flex flex-col gap-4 border-t border-[var(--ps-border)] pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3.5 w-64 max-w-full" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Skeleton rounded="full" className="h-9 w-20" />
            <Skeleton rounded="full" className="h-9 w-28" />
            <Skeleton rounded="full" className="h-9 w-24" />
          </div>
        </section>
      ) : null}
    </div>
  );
}

export function ProductDetailContent({
  product,
  pricing,
  bcvIndicator,
  canManage = false,
  toggling = false,
  deleting = false,
  onEdit,
  onToggleStatus,
  onDelete,
}: ProductDetailContentProps) {
  const bsHelperText = !product.priceReferencial
    ? "Agrega un precio referencial para calcular el equivalente."
    : bcvIndicator.hasRate && bcvIndicator.formattedValue
      ? `Tasa BCV: ${bcvIndicator.formattedValue} Bs/${
          bcvIndicator.effectiveDate ? ` · ${bcvIndicator.effectiveDate}` : ""
        }`
      : "No hay una tasa BCV registrada.";

  return (
    <div className="space-y-7">
      <section className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/45 p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-medium text-[var(--ps-text-secondary)] shadow-xs">
                <Package className="h-3.5 w-3.5" aria-hidden="true" />
                {product.categoryName}
              </span>
              <Badge variant={product.isActive ? "success" : "neutral"}>
                {product.isActive ? "Activo" : "Inactivo"}
              </Badge>
              {!product.categoryIsActive ? (
                <Badge variant="warning">Categoría inactiva</Badge>
              ) : null}
            </div>
            <h2 className="break-words text-2xl font-semibold leading-tight tracking-tight text-[var(--ps-text)] sm:text-3xl">
              {product.description}
            </h2>
          </div>
          <div className="flex shrink-0 flex-col items-start gap-1.5 sm:items-end">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ps-text-secondary)]">
              Estado de precios
            </span>
            <Badge variant={getPriceStatusVariant(product.priceStatus)}>
              {getPriceStatusLabel(product.priceStatus)}
            </Badge>
          </div>
        </div>
      </section>

      <section className="space-y-3.5">
        <div>
          <h3 className="flex items-center gap-2.5 text-base font-semibold text-[var(--ps-text)]">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--ps-teal-soft)] text-[var(--ps-teal-700)]">
              <CircleDollarSign className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>Resumen de precios</span>
          </h3>
          <p className="mt-1 text-xs text-[var(--ps-text-secondary)]">
            Precios actuales del catálogo y su equivalente en bolívares.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <article className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-5 shadow-xs">
            <p className="text-xs font-semibold text-[var(--ps-text-secondary)]">
              PVP Divisas
            </p>
            <p className="ps-tabular mt-3 text-2xl font-semibold tracking-tight text-[var(--ps-text)] sm:text-3xl">
              {pricing.divisasFormatted ?? "—"}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-[var(--ps-text-secondary)]">
              {pricing.divisasFormatted
                ? "Precio para pagos en divisas."
                : "Todavía no tiene precio en divisas."}
            </p>
          </article>

          <article className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-5 shadow-xs">
            <p className="text-xs font-semibold text-[var(--ps-text-secondary)]">
              PVP Referencial
            </p>
            <p className="ps-tabular mt-3 text-2xl font-semibold tracking-tight text-[var(--ps-text)] sm:text-3xl">
              {pricing.referencialFormatted ?? "—"}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-[var(--ps-text-secondary)]">
              {pricing.referencialFormatted
                ? "Precio de referencia del catálogo."
                : "Todavía no tiene precio referencial."}
            </p>
          </article>

          <article className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)]/70 p-5 shadow-xs">
            <p className="text-xs font-semibold text-[var(--ps-green-800)]">
              Equivalente en bolívares
            </p>
            <p className="ps-tabular mt-3 text-2xl font-semibold tracking-tight text-[var(--ps-green-800)] sm:text-3xl">
              {pricing.referencialBsFormatted ?? "—"}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-[var(--ps-text-secondary)]">
              {bsHelperText}
            </p>
          </article>
        </div>
      </section>

      <section className="space-y-3.5">
        <div>
          <h3 className="flex items-center gap-2.5 text-base font-semibold text-[var(--ps-text)]">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--ps-surface-subtle)] text-[var(--ps-text-secondary)]">
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>Registro del producto</span>
          </h3>
          <p className="mt-1 text-xs text-[var(--ps-text-secondary)]">
            Fechas de creación y de la última modificación.
          </p>
        </div>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-4">
            <dt className="text-xs font-medium text-[var(--ps-text-secondary)]">
              Registrado
            </dt>
            <dd className="ps-tabular mt-1.5 text-sm font-semibold text-[var(--ps-text)]">
              {formatDateTimeVe(product.createdAt)}
            </dd>
          </div>
          <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-4">
            <dt className="text-xs font-medium text-[var(--ps-text-secondary)]">
              Última actualización
            </dt>
            <dd className="ps-tabular mt-1.5 text-sm font-semibold text-[var(--ps-text)]">
              {formatDateTimeVe(product.updatedAt)}
            </dd>
          </div>
        </dl>
      </section>

      {canManage ? (
        <section className="flex flex-col gap-4 border-t border-[var(--ps-border)] pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--ps-text)]">
              <SlidersHorizontal className="h-4 w-4 text-[var(--ps-teal-700)]" aria-hidden="true" />
              Acciones del producto
            </h3>
            <p className="mt-1 text-xs text-[var(--ps-text-secondary)]">
              Administra los datos y la disponibilidad en el catálogo.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={onEdit}>
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Editar
            </Button>
            <Button
              variant={product.isActive ? "danger" : "outline"}
              size="sm"
              loading={toggling}
              onClick={onToggleStatus}
            >
              <Power className="h-3.5 w-3.5" aria-hidden="true" />
              {product.isActive ? "Desactivar" : "Reactivar"}
            </Button>
            {product.canDelete ? (
              <Button
                variant="danger"
                size="sm"
                loading={deleting}
                onClick={onDelete}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Eliminar
              </Button>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}
