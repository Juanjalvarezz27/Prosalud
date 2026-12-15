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
      ? `Tasa BCV: ${bcvIndicator.formattedValue}${
          bcvIndicator.effectiveDate ? ` · ${bcvIndicator.effectiveDate}` : ""
        }`
      : "No hay una tasa BCV registrada.";

  const foraneoBsHelperText = !product.priceReferencialForaneo
    ? "Agrega un precio ref. foráneo para calcular el equivalente."
    : bcvIndicator.hasRate && bcvIndicator.formattedValue
      ? `Tasa BCV: ${bcvIndicator.formattedValue}${
          bcvIndicator.effectiveDate ? ` · ${bcvIndicator.effectiveDate}` : ""
        }`
      : "No hay una tasa BCV registrada.";

  return (
    <div className="space-y-4 sm:space-y-7">
      <section className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/45 p-3.5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-5">
          <div className="min-w-0 space-y-2 sm:space-y-3">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-[var(--ps-text-secondary)] shadow-xs sm:gap-2 sm:px-3 sm:py-1.5">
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
            <h2 className="break-words text-lg font-bold leading-snug tracking-tight text-[var(--ps-text)] sm:text-3xl sm:font-semibold sm:leading-tight">
              {product.description}
            </h2>
          </div>
          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--ps-teal-border)]/60 pt-2.5 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ps-text-secondary)]">
              Estado de precios
            </span>
            <Badge variant={getPriceStatusVariant(product.priceStatus)}>
              {getPriceStatusLabel(product.priceStatus)}
            </Badge>
          </div>
        </div>
      </section>

      <section className="space-y-2.5 sm:space-y-3.5">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--ps-text)] sm:gap-2.5 sm:text-base">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--ps-teal-soft)] text-[var(--ps-teal-700)] sm:h-8 sm:w-8 sm:rounded-xl">
              <CircleDollarSign className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>Resumen de precios</span>
          </h3>
          <p className="mt-1 hidden text-xs text-[var(--ps-text-secondary)] sm:block">
            Precios actuales del catálogo y su equivalente en bolívares.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5">
          <article className="rounded-[var(--ps-radius-md)] border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)]/65 p-3 sm:rounded-[var(--ps-radius-lg)] sm:p-5 sm:shadow-xs">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ps-green-800)] sm:text-xs sm:normal-case sm:tracking-normal">
              Divisas ($)
            </p>
            <p className="ps-tabular mt-1 text-xl font-bold tracking-tight text-[var(--ps-green-800)] sm:mt-3 sm:text-3xl sm:font-semibold">
              {pricing.divisasFormatted ?? "—"}
            </p>
            <p className="mt-1.5 hidden text-xs leading-relaxed text-[var(--ps-text-secondary)] sm:block">
              {pricing.divisasFormatted
                ? "Precio para pagos en divisas."
                : "Todavía no tiene precio en divisas."}
            </p>
          </article>

          <article className="rounded-[var(--ps-radius-md)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/65 p-3 sm:rounded-[var(--ps-radius-lg)] sm:p-5 sm:shadow-xs">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ps-teal-700)] sm:text-xs sm:normal-case sm:tracking-normal">
              Referencial ($)
            </p>
            <p className="ps-tabular mt-1 text-xl font-bold tracking-tight text-[var(--ps-teal-700)] sm:mt-3 sm:text-3xl sm:font-semibold">
              {pricing.referencialFormatted ?? "—"}
            </p>
            <p className="mt-1.5 hidden text-xs leading-relaxed text-[var(--ps-text-secondary)] sm:block">
              {pricing.referencialFormatted
                ? "Precio de referencia del catálogo."
                : "Todavía no tiene precio referencial."}
            </p>
          </article>

          <article className="col-span-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-3 sm:col-span-1 sm:rounded-[var(--ps-radius-lg)] sm:border-[var(--ps-teal-border)] sm:bg-[var(--ps-teal-soft)]/40 sm:p-5 sm:shadow-xs">
            <p className="text-[11px] font-semibold text-[var(--ps-teal-700)] sm:text-xs">
              Equivalente en bolívares (Ref.)
            </p>
            <p className="ps-tabular mt-1 text-xl font-bold tracking-tight text-[var(--ps-teal-700)] sm:mt-3 sm:text-3xl sm:font-semibold">
              {pricing.referencialBsFormatted ?? "—"}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-[var(--ps-text-secondary)] sm:mt-2 sm:text-xs">
              {bsHelperText}
            </p>
          </article>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3.5">
          <article className="rounded-[var(--ps-radius-md)] border border-indigo-200 bg-indigo-50/55 p-3 sm:rounded-[var(--ps-radius-lg)] sm:p-5 sm:shadow-xs">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-indigo-700 sm:text-xs sm:normal-case sm:tracking-normal">
              Ref. Foráneo ($)
            </p>
            <p className="ps-tabular mt-1 text-xl font-bold tracking-tight text-indigo-700 sm:mt-3 sm:text-3xl sm:font-semibold">
              {pricing.referencialForaneoFormatted ?? "—"}
            </p>
            <p className="mt-1.5 hidden text-xs leading-relaxed text-[var(--ps-text-secondary)] sm:block">
              {pricing.referencialForaneoFormatted
                ? "Precio referencial para ventas foráneas en bolívares."
                : "Todavía no tiene precio referencial foráneo."}
            </p>
          </article>

          <article className="rounded-[var(--ps-radius-md)] border border-indigo-200 bg-indigo-50/35 p-3 sm:rounded-[var(--ps-radius-lg)] sm:p-5 sm:shadow-xs">
            <p className="text-[11px] font-semibold text-indigo-700 sm:text-xs">
              Equivalente en bolívares (Foráneo)
            </p>
            <p className="ps-tabular mt-1 text-xl font-bold tracking-tight text-indigo-700 sm:mt-3 sm:text-3xl sm:font-semibold">
              {pricing.referencialForaneoBsFormatted ?? "—"}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-[var(--ps-text-secondary)] sm:mt-2 sm:text-xs">
              {foraneoBsHelperText}
            </p>
          </article>
        </div>
      </section>

      <section className="space-y-2.5 sm:space-y-3.5">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--ps-text)] sm:gap-2.5 sm:text-base">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--ps-surface-subtle)] text-[var(--ps-text-secondary)] sm:h-8 sm:w-8 sm:rounded-xl">
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>Registro del producto</span>
          </h3>
          <p className="mt-1 hidden text-xs text-[var(--ps-text-secondary)] sm:block">
            Fechas de creación y de la última modificación.
          </p>
        </div>
        <dl className="divide-y divide-[var(--ps-border)] rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] sm:grid sm:grid-cols-2 sm:gap-3 sm:divide-y-0 sm:border-0 sm:bg-transparent">
          <div className="px-3.5 py-2.5 sm:rounded-[var(--ps-radius-md)] sm:border sm:border-[var(--ps-border)] sm:bg-[var(--ps-surface-subtle)] sm:p-4">
            <dt className="text-xs font-medium text-[var(--ps-text-secondary)]">
              Registrado
            </dt>
            <dd className="ps-tabular mt-0.5 text-sm font-semibold text-[var(--ps-text)] sm:mt-1.5">
              {formatDateTimeVe(product.createdAt)}
            </dd>
          </div>
          <div className="px-3.5 py-2.5 sm:rounded-[var(--ps-radius-md)] sm:border sm:border-[var(--ps-border)] sm:bg-[var(--ps-surface-subtle)] sm:p-4">
            <dt className="text-xs font-medium text-[var(--ps-text-secondary)]">
              Última actualización
            </dt>
            <dd className="ps-tabular mt-0.5 text-sm font-semibold text-[var(--ps-text)] sm:mt-1.5">
              {formatDateTimeVe(product.updatedAt)}
            </dd>
          </div>
        </dl>
      </section>

      {canManage ? (
        <section className="flex flex-col gap-3 border-t border-[var(--ps-border)] pt-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:pt-5">
          <div className="hidden sm:block">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--ps-text)]">
              <SlidersHorizontal className="h-4 w-4 text-[var(--ps-teal-700)]" aria-hidden="true" />
              Acciones del producto
            </h3>
            <p className="mt-1 text-xs text-[var(--ps-text-secondary)]">
              Administra los datos y la disponibilidad en el catálogo.
            </p>
          </div>
          <div className="grid w-full grid-cols-2 gap-2 [&>*]:w-full [&>*:last-child:nth-child(odd)]:col-span-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:[&>*]:w-auto">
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
