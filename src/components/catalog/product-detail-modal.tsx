"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Package } from "lucide-react";
import { Button, ConfirmDialog, Modal } from "@/src/components/ui";
import {
  type ProductBsEquivalent,
} from "@/src/lib/catalog/pricing";
import type { CategoryOption, ProductDetailItem } from "@/src/lib/catalog/queries";
import { notify } from "@/src/lib/notify";
import {
  ProductDetailContent,
  ProductDetailSkeleton,
} from "./product-detail-card";
import { ProductFormModal } from "./product-form-modal";

interface ProductDetailApiResponse {
  product: ProductDetailItem;
  pricing: ProductBsEquivalent;
  bcvRate: {
    value: string | null;
    formattedValue: string;
    effectiveDate: string | null;
    isOutdated: boolean;
  };
}

export interface ProductDetailModalProps {
  productId: string | null;
  onClose: () => void;
  onProductChanged?: () => void;
  canManage?: boolean;
  categories?: CategoryOption[];
}

// Detalle de producto en modal: carga los datos desde la API y permite editar o cambiar estado
export function ProductDetailModal({
  productId,
  onClose,
  onProductChanged,
  canManage = false,
  categories = [],
}: ProductDetailModalProps) {
  const router = useRouter();
  const [data, setData] = React.useState<ProductDetailApiResponse | null>(null);
  const [error, setError] = React.useState<{
    productId: string;
    message: string;
  } | null>(null);
  const [reloadToken, setReloadToken] = React.useState(0);
  const [toggling, setToggling] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  const [statusConfirmOpen, setStatusConfirmOpen] = React.useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  React.useEffect(() => {
    if (!productId) return;
    let cancelled = false;

    fetch(`/api/products/${productId}`)
      .then(async (res) => {
        const json = (await res.json().catch(() => null)) as
          | ProductDetailApiResponse
          | { error?: string }
          | null;
        if (cancelled) return;

        if (!res.ok || !json || !("product" in json)) {
          setData(null);
          setError({
            productId,
            message:
              (json && "error" in json ? json.error : undefined) ??
              "No se pudo cargar el detalle del producto.",
          });
          return;
        }

        setError(null);
        setData(json);
      })
      .catch(() => {
        if (cancelled) return;
        setData(null);
        setError({
          productId,
          message: "Error de conexión al cargar el detalle del producto.",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [productId, reloadToken]);

  const ready = data !== null && data.product.id === productId;
  const currentError =
    error && error.productId === productId ? error.message : null;

  const handleToggleStatus = async () => {
    if (!data || toggling) return;
    const nextActive = !data.product.isActive;
    setToggling(true);
    try {
      const res = await fetch(`/api/products/${data.product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_status",
          isActive: nextActive,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!res.ok) {
        notify.error(json?.error ?? "No se pudo cambiar el estado.");
        return;
      }

      notify.success(
        nextActive ? "Producto reactivado" : "Producto desactivado"
      );
      if (!nextActive) setStatusConfirmOpen(false);
      setData((prev) =>
        prev
          ? {
              ...prev,
              product: {
                ...prev.product,
                isActive: nextActive,
                canDelete: false,
              },
            }
          : prev
      );
      onProductChanged?.();
      router.refresh();
    } catch {
      notify.error("Error de conexión al actualizar el producto.");
    } finally {
      setToggling(false);
    }
  };

  const handleDelete = async () => {
    if (!data || deleting) return;
    setDeleting(true);

    try {
      const res = await fetch(`/api/products/${data.product.id}`, {
        method: "DELETE",
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!res.ok) {
        notify.error(json?.error ?? "No se pudo eliminar el producto.");
        if (res.status === 409) {
          setDeleteConfirmOpen(false);
          setData(null);
          setReloadToken((value) => value + 1);
        }
        return;
      }

      notify.success("Producto eliminado.");
      setDeleteConfirmOpen(false);
      onClose();
      onProductChanged?.();
      router.refresh();
    } catch {
      notify.error("Error de conexión al eliminar el producto.");
    } finally {
      setDeleting(false);
    }
  };

  const handleSaved = () => {
    setData(null);
    setError(null);
    setReloadToken((value) => value + 1);
    onProductChanged?.();
    router.refresh();
  };

  return (
    <>
      <Modal
        open={Boolean(productId) && !editOpen}
        onClose={() => {
          if (editOpen || statusConfirmOpen || deleteConfirmOpen) return;
          onClose();
        }}
        title="Detalle de producto"
        description="Información, precios y gestión del producto seleccionado"
        titleIcon={<Package className="h-5 w-5" aria-hidden="true" />}
        size="2xl"
      >
        {currentError ? (
          <div className="space-y-3">
            <p className="text-sm font-medium text-[var(--ps-danger-text)]">
              {currentError}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setReloadToken((value) => value + 1)}
            >
              Reintentar
            </Button>
          </div>
        ) : ready && data ? (
          <ProductDetailContent
            product={data.product}
            pricing={data.pricing}
            bcvIndicator={{
              hasRate: Boolean(data.bcvRate.value),
              formattedValue: data.bcvRate.formattedValue,
              effectiveDate: data.bcvRate.effectiveDate,
            }}
            canManage={canManage}
            toggling={toggling}
            deleting={deleting}
            onEdit={() => setEditOpen(true)}
            onToggleStatus={() => {
              if (data.product.isActive) {
                setStatusConfirmOpen(true);
              } else {
                void handleToggleStatus();
              }
            }}
            onDelete={() => setDeleteConfirmOpen(true)}
          />
        ) : (
          <ProductDetailSkeleton canManage={canManage} />
        )}
      </Modal>

      {canManage && editOpen && ready && data ? (
        <ProductFormModal
          open={editOpen}
          onClose={() => setEditOpen(false)}
          categories={categories}
          product={data.product}
          onSaved={handleSaved}
        />
      ) : null}

      <ConfirmDialog
        open={statusConfirmOpen}
        onClose={() => {
          if (!toggling) setStatusConfirmOpen(false);
        }}
        onConfirm={() => void handleToggleStatus()}
        title={`¿Desactivar ${data?.product.description ?? "producto"}?`}
        description="El producto dejará de aparecer como activo en el catálogo, pero conservará su historial."
        confirmLabel="Desactivar"
        loading={toggling}
        confirmationPhrase="DESACTIVAR"
      />

      <ConfirmDialog
        open={deleteConfirmOpen}
        onClose={() => {
          if (!deleting) setDeleteConfirmOpen(false);
        }}
        onConfirm={() => void handleDelete()}
        title="Eliminar producto"
        description={
          data
            ? `¿Eliminar "${data.product.description}"? Solo se pueden eliminar productos sin historial asociado. Esta acción no se puede deshacer.`
            : ""
        }
        confirmLabel="Eliminar"
        loading={deleting}
        confirmationPhrase="ELIMINAR"
      />
    </>
  );
}
