"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarClock, Package, Pencil, Power } from "lucide-react";
import { Badge, Button, Card, SkeletonText } from "@/src/components/ui";
import { formatDateTimeVe } from "@/src/lib/dates";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import { getPriceStatusLabel, getPriceStatusVariant } from "@/src/lib/catalog/labels";
import type { ProductBsEquivalent } from "@/src/lib/catalog/pricing";
import type { CategoryOption, ProductDetailItem } from "@/src/lib/catalog/queries";
import { notify } from "@/src/lib/notify";
import { ProductFormModal } from "./product-form-modal";

export interface ProductDetailCardProps {
  product: ProductDetailItem;
  pricing: ProductBsEquivalent;
  bcvIndicator: BcvIndicatorData;
  canManage?: boolean;
  categories?: CategoryOption[];
}

export function ProductDetailSkeleton() {
  return (
    <div className="space-y-4">
      <SkeletonText lines={1} className="max-w-44" />
      <Card layer={1} padding="lg" className="space-y-5">
        <SkeletonText lines={2} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] p-4">
            <SkeletonText lines={2} />
          </div>
          <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] p-4">
            <SkeletonText lines={2} />
          </div>
          <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] p-4">
            <SkeletonText lines={2} />
          </div>
        </div>
      </Card>
    </div>
  );
}

// Vista de detalle de producto con ambos precios y equivalente en Bs a tasa vigente (3.3)
export function ProductDetailCard({
  product,
  pricing,
  bcvIndicator,
  canManage = false,
  categories = [],
}: ProductDetailCardProps) {
  const router = useRouter();
  const [editOpen, setEditOpen] = React.useState(false);
  const [toggling, setToggling] = React.useState(false);

  const handleToggleStatus = async () => {
    setToggling(true);
    const nextActive = !product.isActive;
    try {
      const res = await fetch(`/api/products/${product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle_status", isActive: nextActive }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        notify.error(data.error ?? "No se pudo cambiar el estado.");
        return;
      }
      notify.success(
        nextActive ? "Producto reactivado" : "Producto desactivado"
      );
      router.refresh();
    } catch {
      notify.error("Error de conexión al actualizar el producto.");
    } finally {
      setToggling(false);
    }
  };

  const bsHelperText = !product.priceReferencial
    ? "Requiere PVP Referencial para calcular Bs."
    : bcvIndicator.hasRate && bcvIndicator.formattedValue
      ? `Tasa BCV ${bcvIndicator.formattedValue} Bs/$${bcvIndicator.effectiveDate ? ` (${bcvIndicator.effectiveDate})` : ""}`
      : "Sin tasa BCV registrada";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/productos"
          className="ps-pressable inline-flex items-center gap-1.5 rounded-full border border-[var(--ps-border)] bg-white px-3.5 py-2 text-xs font-medium text-[var(--ps-text)] shadow-xs transition hover:bg-[var(--ps-surface-subtle)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Volver al catálogo
        </Link>

        {canManage ? (
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditOpen(true)}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Editar
            </Button>
            <Button
              variant={product.isActive ? "danger" : "outline"}
              size="sm"
              loading={toggling}
              onClick={() => void handleToggleStatus()}
            >
              <Power className="h-3.5 w-3.5" aria-hidden="true" />
              {product.isActive ? "Desactivar" : "Reactivar"}
            </Button>
          </div>
        ) : null}
      </div>

      <Card layer={1} padding="lg" className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ps-text-secondary)]">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Package className="h-3.5 w-3.5" aria-hidden="true" />
                {product.categoryName}
              </span>
              {!product.categoryIsActive ? (
                <Badge variant="neutral">Categoría inactiva</Badge>
              ) : null}
              {!product.isActive ? (
                <Badge variant="danger">Producto inactivo</Badge>
              ) : null}
            </div>
            <h2 className="text-lg font-semibold tracking-tight text-[var(--ps-text)] sm:text-xl">
              {product.description}
            </h2>
          </div>

          <Badge variant={getPriceStatusVariant(product.priceStatus)}>
            {getPriceStatusLabel(product.priceStatus)}
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="ps-layer-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] p-4">
            <p className="text-xs font-medium text-[var(--ps-text-secondary)]">
              PVP Divisas ($)
            </p>
            <p className="ps-tabular mt-1.5 text-2xl font-semibold text-[var(--ps-text)]">
              {pricing.divisasFormatted ?? "—"}
            </p>
            <p className="mt-1 text-xs text-[var(--ps-text-secondary)]">
              {pricing.divisasFormatted
                ? "Base para pagos en efectivo ($)"
                : "Precio Divisas sin definir"}
            </p>
          </div>

          <div className="ps-layer-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] p-4">
            <p className="text-xs font-medium text-[var(--ps-text-secondary)]">
              PVP Referencial ($)
            </p>
            <p className="ps-tabular mt-1.5 text-2xl font-semibold text-[var(--ps-text)]">
              {pricing.referencialFormatted ?? "—"}
            </p>
            <p className="mt-1 text-xs text-[var(--ps-text-secondary)]">
              {pricing.referencialFormatted
                ? "Base referencial BCV"
                : "Precio Referencial sin definir"}
            </p>
          </div>

          <div className="ps-layer-2 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] p-4">
            <p className="text-xs font-medium text-[var(--ps-text-secondary)]">
              Equivalente en Bs.
            </p>
            <p className="ps-tabular mt-1.5 text-2xl font-semibold text-[var(--ps-green-700)]">
              {pricing.referencialBsFormatted ?? "—"}
            </p>
            <p className="mt-1 text-xs text-[var(--ps-text-secondary)]">
              {bsHelperText}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-[var(--ps-border)] pt-4 text-xs text-[var(--ps-text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            Actualizado: {formatDateTimeVe(product.updatedAt)}
          </span>
          <span>Registrado: {formatDateTimeVe(product.createdAt)}</span>
        </div>
      </Card>

      {canManage ? (
        <ProductFormModal
          open={editOpen}
          onClose={() => setEditOpen(false)}
          categories={categories}
          product={product}
          onSaved={() => router.refresh()}
        />
      ) : null}
    </div>
  );
}
