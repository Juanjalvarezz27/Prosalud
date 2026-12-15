"use client";

import * as React from "react";
import { Badge, Button, Input, Modal, Select } from "@/src/components/ui";
import { computePriceStatus } from "@/src/lib/catalog/normalize";
import {
  getPriceStatusLabel,
  getPriceStatusVariant,
} from "@/src/lib/catalog/labels";
import type { CategoryOption, ProductListItem } from "@/src/lib/catalog/queries";
import { notify } from "@/src/lib/notify";

export interface ProductFormModalProps {
  open: boolean;
  onClose: () => void;
  categories: CategoryOption[];
  initialCategoryId?: string;
  product?: ProductListItem | null;
  onSaved: (product: ProductListItem) => void;
}

interface InnerFormProps {
  activeCategories: CategoryOption[];
  initialCategoryId?: string;
  product?: ProductListItem | null;
  onClose: () => void;
  onSaved: (product: ProductListItem) => void;
  submitting: boolean;
  setSubmitting: React.Dispatch<React.SetStateAction<boolean>>;
}

function ProductFormBody({
  activeCategories,
  initialCategoryId,
  product,
  onClose,
  onSaved,
  setSubmitting,
}: InnerFormProps) {
  const isEditing = Boolean(product);
  const [categoryId, setCategoryId] = React.useState(
    () =>
      product?.categoryId ??
      initialCategoryId ??
      activeCategories[0]?.id ??
      ""
  );
  const [description, setDescription] = React.useState(
    () => product?.description ?? ""
  );
  const [priceDivisas, setPriceDivisas] = React.useState(
    () => product?.priceDivisas ?? ""
  );
  const [priceReferencial, setPriceReferencial] = React.useState(
    () => product?.priceReferencial ?? ""
  );
  const [priceReferencialForaneo, setPriceReferencialForaneo] = React.useState(
    () => product?.priceReferencialForaneo ?? ""
  );
  const [formError, setFormError] = React.useState<string | null>(null);

  const previewStatus = computePriceStatus(priceDivisas, priceReferencial);

  const categoryOptions = React.useMemo(
    () =>
      activeCategories.map((c) => ({
        value: c.id,
        label: c.isActive ? c.name : `${c.name} (Inactiva)`,
      })),
    [activeCategories]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      const url = isEditing ? `/api/products/${product!.id}` : "/api/products";
      const method = isEditing ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update",
          categoryId,
          description,
          priceDivisas: priceDivisas.trim() || null,
          priceReferencial: priceReferencial.trim() || null,
          priceReferencialForaneo: priceReferencialForaneo.trim() || null,
        }),
      });

      const data = (await res.json().catch(() => null)) as {
        product?: ProductListItem;
        error?: string;
      } | null;

      if (!res.ok || !data?.product) {
        setFormError(data?.error ?? "No se pudo guardar el producto.");
        return;
      }

      notify.success(isEditing ? "Producto actualizado" : "Producto creado");
      onSaved(data.product);
      onClose();
    } catch {
      setFormError("Error de conexión al guardar el producto.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form id="product-form" onSubmit={handleSubmit} className="space-y-4">
      <Select
        label="Categoría"
        value={categoryId}
        onChange={(e) => setCategoryId(e.target.value)}
        options={
          categoryOptions.length > 0
            ? categoryOptions
            : [{ value: "", label: "Crea una categoría primero" }]
        }
        disabled={categoryOptions.length === 0}
      />

      <Input
        label="Descripción"
        placeholder="Ej. Acido Urico Directo 2x100ml"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        required
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Input
          label="PVP Divisas ($)"
          placeholder="Ej. 17,28"
          value={priceDivisas}
          onChange={(e) => setPriceDivisas(e.target.value)}
        />
        <Input
          label="PVP Referencial ($)"
          placeholder="Ej. 21,77"
          value={priceReferencial}
          onChange={(e) => setPriceReferencial(e.target.value)}
        />
        <Input
          label="PVP Ref. Foráneo ($)"
          placeholder="Ej. 24,50"
          value={priceReferencialForaneo}
          onChange={(e) => setPriceReferencialForaneo(e.target.value)}
        />
      </div>

      <div className="flex items-center justify-between rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] px-3.5 py-2.5 text-xs">
        <span className="text-[var(--ps-text-secondary)]">
          Estado resultante del precio:
        </span>
        <Badge variant={getPriceStatusVariant(previewStatus)}>
          {getPriceStatusLabel(previewStatus)}
        </Badge>
      </div>

      {formError ? (
        <p className="text-xs font-medium text-[var(--ps-danger-text)]">
          {formError}
        </p>
      ) : null}
    </form>
  );
}

// Modal para crear o editar un producto del catálogo (solo ADMIN, 3.5)
export function ProductFormModal({
  open,
  onClose,
  categories,
  initialCategoryId,
  product,
  onSaved,
}: ProductFormModalProps) {
  const isEditing = Boolean(product);
  const [submitting, setSubmitting] = React.useState(false);

  const activeCategories = React.useMemo(
    () =>
      categories.filter(
        (c) => c.isActive || (product && c.id === product.categoryId)
      ),
    [categories, product]
  );

  return (
    <Modal
      open={open}
      onClose={() => !submitting && onClose()}
      title={isEditing ? "Editar producto" : "Nuevo producto"}
      description="Completa la información y los precios del producto."
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="product-form"
            loading={submitting}
            disabled={activeCategories.length === 0}
          >
            {isEditing ? "Guardar cambios" : "Crear producto"}
          </Button>
        </>
      }
    >
      {open ? (
        <ProductFormBody
          key={`${product?.id ?? "new"}:${initialCategoryId ?? ""}`}
          activeCategories={activeCategories}
          initialCategoryId={initialCategoryId}
          product={product}
          onClose={onClose}
          onSaved={onSaved}
          submitting={submitting}
          setSubmitting={setSubmitting}
        />
      ) : null}
    </Modal>
  );
}
