"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Eye, Package, Pencil, Plus, Power, Search, Tag } from "lucide-react";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  IconActionButton,
  Input,
  Modal,
  Pagination,
  Skeleton,
  SkeletonTable,
} from "@/src/components/ui";
import { ProductDetailModal } from "./product-detail-modal";
import { ProductFormModal } from "./product-form-modal";
import {
  getPriceStatusLabel,
  getPriceStatusVariant,
} from "@/src/lib/catalog/labels";
import { formatNumberVe, formatUsd } from "@/src/lib/format";
import { parseCents } from "@/src/lib/money";
import { notify } from "@/src/lib/notify";
import type {
  CategoryManageItem,
  ProductListItem,
  ProductListResponse,
} from "@/src/lib/catalog/queries";

const CATEGORY_PRODUCTS_PAGE_SIZE = 30;

function formatOptionalUsd(value: string | null): string {
  if (!value) return "—";
  return formatUsd(parseCents(value));
}

export interface CategoriesManagerProps {
  initialCategories: CategoryManageItem[];
  initialSearch?: string;
}

export function CategoriesManagerSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando categorías" className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton className="h-12 w-52" />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Skeleton className="h-11 w-full sm:w-72" />
          <Skeleton rounded="full" className="h-10 w-full sm:w-40" />
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {Array.from({ length: 6 }, (_, index) => (
          <div
            key={index}
            className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-4 shadow-xs"
          >
            <div className="flex items-center gap-3">
              <Skeleton rounded="lg" className="h-10 w-10 shrink-0" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
              <Skeleton rounded="full" className="h-8 w-16 shrink-0" />
            </div>
            <Skeleton className="mt-4 h-3 w-1/3" />
          </div>
        ))}
      </div>
    </div>
  );
}

// Gestión CRUD de categorías exclusiva para administrador (3.4)
export function CategoriesManager({
  initialCategories,
  initialSearch = "",
}: CategoriesManagerProps) {
  const router = useRouter();
  const [categories, setCategories] =
    React.useState<CategoryManageItem[]>(initialCategories);
  const [search, setSearch] = React.useState(initialSearch);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<CategoryManageItem | null>(null);
  const [nameInput, setNameInput] = React.useState("");
  const [formError, setFormError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [toggleTarget, setToggleTarget] =
    React.useState<CategoryManageItem | null>(null);
  const [toggling, setToggling] = React.useState(false);
  const [detailCategory, setDetailCategory] =
    React.useState<CategoryManageItem | null>(null);
  const [detailProducts, setDetailProducts] =
    React.useState<ProductListResponse | null>(null);
  const [detailPage, setDetailPage] = React.useState(1);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [detailError, setDetailError] = React.useState<string | null>(null);
  const detailRequestId = React.useRef(0);
  const [productFormOpen, setProductFormOpen] = React.useState(false);
  const [editingProduct, setEditingProduct] =
    React.useState<ProductListItem | null>(null);
  const [detailProductId, setDetailProductId] = React.useState<string | null>(
    null
  );

  const filtered = React.useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return categories;
    return categories.filter((c) => c.name.toLowerCase().includes(term));
  }, [categories, search]);

  const openCreateModal = () => {
    setEditing(null);
    setNameInput("");
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (category: CategoryManageItem) => {
    setEditing(category);
    setNameInput(category.name);
    setFormError(null);
    setModalOpen(true);
  };

  const loadCategoryProducts = async (
    category: CategoryManageItem,
    page: number
  ) => {
    const requestId = ++detailRequestId.current;
    setDetailPage(page);
    setDetailLoading(true);
    setDetailError(null);

    const params = new URLSearchParams({
      categoryId: category.id,
      page: String(page),
      pageSize: String(CATEGORY_PRODUCTS_PAGE_SIZE),
      status: "all",
    });

    try {
      const response = await fetch(`/api/products?${params.toString()}`, {
        cache: "no-store",
      });
      const result = (await response.json().catch(() => null)) as
        | ProductListResponse
        | { error?: string }
        | null;

      if (requestId !== detailRequestId.current) return;

      if (
        !response.ok ||
        !result ||
        !("items" in result) ||
        !("pagination" in result)
      ) {
        const message =
          result && "error" in result && result.error
            ? result.error
            : "No se pudieron cargar los productos de esta categoría.";
        setDetailError(message);
        notify.error(message);
        return;
      }

      setDetailProducts(result);
      setDetailCategory((current) =>
        current?.id === category.id
          ? { ...current, productCount: result.pagination.total }
          : current
      );
      setCategories((current) =>
        current.map((item) =>
          item.id === category.id
            ? { ...item, productCount: result.pagination.total }
            : item
        )
      );
    } catch {
      if (requestId === detailRequestId.current) {
        const message = "Error de conexión al cargar los productos.";
        setDetailError(message);
        notify.error(message);
      }
    } finally {
      if (requestId === detailRequestId.current) {
        setDetailLoading(false);
      }
    }
  };

  const openCategoryDetails = (category: CategoryManageItem) => {
    setDetailCategory(category);
    setDetailProducts(null);
    setDetailPage(1);
    void loadCategoryProducts(category, 1);
  };

  const closeCategoryDetails = () => {
    detailRequestId.current += 1;
    setDetailCategory(null);
    setDetailProducts(null);
    setDetailLoading(false);
    setDetailError(null);
  };

  const refreshCategories = async () => {
    try {
      const response = await fetch("/api/categories", { cache: "no-store" });
      const result = (await response.json().catch(() => null)) as
        | { items?: CategoryManageItem[]; error?: string }
        | null;

      if (!response.ok || !result || !Array.isArray(result.items)) {
        notify.error(
          result?.error ?? "No se pudieron actualizar las categorías."
        );
        return;
      }

      setCategories(result.items);
      setDetailCategory((current) =>
        current
          ? result.items?.find((category) => category.id === current.id) ??
            current
          : null
      );
    } catch {
      notify.error("Error de conexión al actualizar las categorías.");
    }
  };

  const handleCategoryProductChanged = () => {
    if (detailCategory) {
      void loadCategoryProducts(detailCategory, 1);
    }
    void refreshCategories();
  };

  const handleCategoryProductSaved = () => {
    if (detailCategory) {
      void loadCategoryProducts(detailCategory, 1);
    }
    void refreshCategories();
    router.refresh();
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      const url = editing
        ? `/api/categories/${editing.id}`
        : "/api/categories";
      const method = editing ? "PATCH" : "POST";
      const payload = editing
        ? { action: "rename", name: nameInput }
        : { name: nameInput };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => null)) as {
        category?: CategoryManageItem;
        error?: string;
      } | null;

      if (!res.ok || !data?.category) {
        setFormError(data?.error ?? "No se pudo guardar la categoría.");
        return;
      }

      if (editing) {
        setCategories((prev) =>
          prev.map((c) => (c.id === data.category!.id ? data.category! : c))
        );
        notify.success("Categoría actualizada");
      } else {
        setCategories((prev) => [...prev, data.category!]);
        notify.success("Categoría creada");
      }

      setModalOpen(false);
      router.refresh();
    } catch {
      setFormError("Error de conexión al guardar la categoría.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (category: CategoryManageItem) => {
    if (toggling) return;
    const nextActive = !category.isActive;
    setToggling(true);
    try {
      const res = await fetch(`/api/categories/${category.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle_status", isActive: nextActive }),
      });

      const data = (await res.json().catch(() => null)) as {
        category?: CategoryManageItem;
        error?: string;
      } | null;

      if (!res.ok || !data?.category) {
        notify.error(data?.error ?? "No se pudo cambiar el estado.");
        return;
      }

      setCategories((prev) =>
        prev.map((c) => (c.id === data.category!.id ? data.category! : c))
      );
      notify.success(
        nextActive ? "Categoría reactivada" : "Categoría desactivada"
      );
      setToggleTarget(null);
      router.refresh();
    } catch {
      notify.error("Error de conexión al actualizar la categoría.");
    } finally {
      setToggling(false);
    }
  };

  const handleRequestToggleStatus = (category: CategoryManageItem) => {
    if (category.isActive) {
      setToggleTarget(category);
      return;
    }

    void handleToggleStatus(category);
  };

  const closeProductForm = () => {
    setProductFormOpen(false);
    setEditingProduct(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-12 min-w-12 items-center justify-center rounded-2xl bg-[var(--ps-teal-soft)] px-2 text-lg font-bold tabular-nums text-[var(--ps-teal-700)]">
            {formatNumberVe(filtered.length, 0)}
          </span>
          <p className="text-sm font-semibold text-[var(--ps-text)]">
            {filtered.length === 1
              ? "categoría encontrada"
              : "categorías encontradas"}
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="w-full sm:w-72">
            <Input
              aria-label="Buscar categorías por nombre"
              placeholder="Filtrar por nombre…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
              surface="white"
            />
          </div>
          <Button className="w-full shrink-0 sm:w-auto" onClick={openCreateModal}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nueva categoría
          </Button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={search ? "No se encontraron categorías" : "Sin categorías registradas"}
          description={
            search
              ? "Prueba con otro nombre."
              : "Crea la primera categoría para organizar el catálogo de productos."
          }
          action={
            !search ? (
              <Button onClick={openCreateModal}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nueva categoría
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filtered.map((category) => (
            <article
              key={category.id}
              className="relative cursor-pointer rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-4 shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--ps-green-border)] hover:shadow-md"
            >
              <button
                type="button"
                aria-label={`Ver productos de ${category.name}`}
                aria-haspopup="dialog"
                onClick={() => openCategoryDetails(category)}
                className="absolute inset-0 z-0 cursor-pointer rounded-[var(--ps-radius-lg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ps-green-700)]"
              >
                <span className="sr-only">
                  Ver productos de {category.name}
                </span>
              </button>

              <div className="pointer-events-none relative z-10">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)] text-[var(--ps-green-800)]">
                    <Tag className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                    <p className="line-clamp-2 min-w-0 flex-1 text-sm font-semibold leading-5 text-[var(--ps-text)]">
                      {category.name}
                    </p>
                    <Badge
                      className="shrink-0"
                      variant={category.isActive ? "success" : "danger"}
                    >
                      {category.isActive ? "Activa" : "Inactiva"}
                    </Badge>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--ps-border)] pt-3">
                  <p className="text-xs text-[var(--ps-text-secondary)]">
                    <span className="font-semibold tabular-nums text-[var(--ps-text)]">
                      {formatNumberVe(category.productCount, 0)}
                    </span>{" "}
                    producto{category.productCount === 1 ? "" : "s"}
                  </p>

                  <div className="flex shrink-0 items-center gap-1">
                    <IconActionButton
                      label={`Abrir ficha de ${category.name}`}
                      tooltipLabel="Ver ficha"
                      tooltipPosition="top"
                      className="pointer-events-auto"
                      onClick={() => openCategoryDetails(category)}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    </IconActionButton>
                    <IconActionButton
                      label={`Editar categoría ${category.name}`}
                      tooltipLabel="Editar"
                      tooltipPosition="top"
                      className="pointer-events-auto"
                      onClick={() => openEditModal(category)}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </IconActionButton>
                    <IconActionButton
                      label={
                        category.isActive
                          ? `Desactivar categoría ${category.name}`
                          : `Reactivar categoría ${category.name}`
                      }
                      tooltipLabel={category.isActive ? "Desactivar" : "Reactivar"}
                      tooltipPosition="left"
                      variant={category.isActive ? "danger" : "outline"}
                      className="pointer-events-auto"
                      onClick={() => handleRequestToggleStatus(category)}
                    >
                      <Power className="h-3.5 w-3.5" aria-hidden="true" />
                    </IconActionButton>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => !submitting && setModalOpen(false)}
        title={editing ? "Editar categoría" : "Nueva categoría"}
        description={
          editing
            ? "Modifica el nombre visible de la categoría en el catálogo."
            : "Registra una nueva categoría o marca para agrupar productos."
        }
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setModalOpen(false)}
              disabled={submitting}
            >
              Cancelar
            </Button>
            <Button type="submit" form="category-form" loading={submitting}>
              {editing ? "Guardar cambios" : "Crear categoría"}
            </Button>
          </>
        }
      >
        <form id="category-form" onSubmit={handleSave} className="space-y-3">
          <Input
            label="Nombre de la categoría"
            placeholder="Ej. BIOTECNICA"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            error={formError ?? undefined}
            autoFocus
            required
          />
        </form>
      </Modal>

      <Modal
        open={Boolean(detailCategory) && !detailProductId && !productFormOpen}
        onClose={() => {
          if (!productFormOpen && !detailProductId) closeCategoryDetails();
        }}
        title={
          detailCategory
            ? `Productos de ${detailCategory.name}`
            : "Productos de categoría"
        }
        description={
          detailCategory
            ? `${detailCategory.productCount} productos registrados. Incluye activos e inactivos.`
            : undefined
        }
        titleIcon={<Tag className="h-5 w-5" aria-hidden="true" />}
        size="wide"
      >
        <div className="mb-3 flex justify-end">
          <Button
            onClick={() => {
              setEditingProduct(null);
              setProductFormOpen(true);
            }}
            disabled={!detailCategory?.isActive}
            title={
              detailCategory?.isActive
                ? undefined
                : "Reactiva la categoría para agregar productos."
            }
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Agregar producto
          </Button>
        </div>
        {detailLoading ? (
          <div aria-busy="true" aria-label="Cargando productos">
            <SkeletonTable rows={5} columns={4} variant="product" />
          </div>
        ) : detailError ? (
          <div
            role="alert"
            className="flex flex-col items-start gap-3 rounded-[var(--ps-radius-md)] border border-[var(--ps-danger-border)] bg-[var(--ps-danger-bg)] p-4 text-sm text-[var(--ps-danger-text)] sm:flex-row sm:items-center sm:justify-between"
          >
            <p>{detailError}</p>
            {detailCategory ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  void loadCategoryProducts(detailCategory, detailPage)
                }
              >
                Reintentar
              </Button>
            ) : null}
          </div>
        ) : detailProducts?.items.length ? (
          <>
            <div className="grid gap-3 md:grid-cols-2">
              {detailProducts.items.map((product) => (
                <article
                  key={product.id}
                  className="relative cursor-pointer rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-3.5 shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--ps-green-border)] hover:shadow-md"
                  onClick={(event) => {
                    if ((event.target as Element).closest("button")) return;
                    setDetailProductId(product.id);
                  }}
                >
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-start gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)] text-[var(--ps-green-800)]">
                        <Package className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm font-semibold leading-5 text-[var(--ps-text)]">
                          {product.description}
                        </p>
                        <p className="mt-0.5 truncate text-xs font-medium text-[var(--ps-text-secondary)]">
                          {detailCategory?.name ?? product.categoryName}
                          {!product.isActive ? " · Inactivo" : ""}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 border-t border-[var(--ps-border)] pt-2.5">
                      <div className="rounded-[var(--ps-radius-sm)] border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)]/65 px-2 py-2 text-center">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ps-green-800)]">
                          Divisas
                        </p>
                        <p className="ps-tabular mt-0.5 text-sm font-bold text-[var(--ps-green-800)]">
                          {formatOptionalUsd(product.priceDivisas)}
                        </p>
                      </div>
                      <div className="rounded-[var(--ps-radius-sm)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/65 px-2 py-2 text-center">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ps-teal-700)]">
                          Ref.
                        </p>
                        <p className="ps-tabular mt-0.5 text-sm font-bold text-[var(--ps-teal-700)]">
                          {formatOptionalUsd(product.priceReferencial)}
                        </p>
                      </div>
                      <div className="rounded-[var(--ps-radius-sm)] border border-indigo-200 bg-indigo-50/65 px-2 py-2 text-center">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                          Foráneo
                        </p>
                        <p className="ps-tabular mt-0.5 text-sm font-bold text-indigo-700">
                          {formatOptionalUsd(product.priceReferencialForaneo)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 border-t border-[var(--ps-border)] pt-2.5">
                      <Badge
                        variant={getPriceStatusVariant(product.priceStatus)}
                        className="shrink-0"
                      >
                        {getPriceStatusLabel(product.priceStatus)}
                      </Badge>
                      <div className="pointer-events-auto flex items-center gap-1">
                        <IconActionButton
                          label={`Ver ficha de ${product.description}`}
                          tooltipLabel="Ver ficha"
                          tooltipPosition="top"
                          onClick={() => setDetailProductId(product.id)}
                        >
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        </IconActionButton>
                        <IconActionButton
                          label={`Editar producto ${product.description}`}
                          tooltipLabel="Editar"
                          tooltipPosition="top"
                          onClick={() => {
                            setEditingProduct(product);
                            setProductFormOpen(true);
                          }}
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </IconActionButton>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
            <Pagination
              pagination={detailProducts.pagination}
              onPageChange={(page) => {
                if (detailCategory) {
                  void loadCategoryProducts(detailCategory, page);
                }
              }}
              itemLabel="productos"
            />
          </>
        ) : (
          <EmptyState
            title="Sin productos en esta categoría"
            description="No hay productos registrados para mostrar."
          />
        )}
      </Modal>

      <ProductFormModal
        open={productFormOpen}
        onClose={closeProductForm}
        categories={categories}
        initialCategoryId={detailCategory?.id}
        product={editingProduct}
        onSaved={handleCategoryProductSaved}
      />

      <ProductDetailModal
        productId={detailProductId}
        onClose={() => setDetailProductId(null)}
        onProductChanged={handleCategoryProductChanged}
        canManage
        categories={categories}
      />

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => {
          if (!toggling) setToggleTarget(null);
        }}
        onConfirm={() => {
          if (toggleTarget) void handleToggleStatus(toggleTarget);
        }}
        loading={toggling}
        title={`¿Desactivar ${toggleTarget?.name ?? "categoría"}?`}
        description="La categoría dejará de estar disponible para asignarla a nuevos productos."
        confirmLabel="Desactivar"
        confirmationPhrase="DESACTIVAR"
      />
    </div>
  );
}
