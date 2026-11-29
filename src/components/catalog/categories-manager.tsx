"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Power, Search, Tag } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  EmptyState,
  IconActionButton,
  Input,
  Modal,
  Pagination,
  Skeleton,
  SkeletonField,
  SkeletonTable,
  type DataTableColumn,
} from "@/src/components/ui";
import { useUrlSearchFilters } from "@/src/hooks/use-url-filters";
import { ProductDetailModal } from "./product-detail-modal";
import { ProductFormModal } from "./product-form-modal";
import {
  getPriceStatusLabel,
  getPriceStatusVariant,
} from "@/src/lib/catalog/labels";
import { formatUsd } from "@/src/lib/format";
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

function buildCategoryProductColumns(
  onViewProduct: (productId: string) => void,
  onEditProduct: (product: ProductListItem) => void
): Array<DataTableColumn<ProductListItem>> {
  return [
    {
      key: "description",
      header: "Producto",
      render: (row) => (
        <div className="flex flex-col gap-0.5">
          <button
            type="button"
            onClick={() => onViewProduct(row.id)}
            className="cursor-pointer text-left font-medium text-[var(--ps-text)] hover:text-[var(--ps-accent)] hover:underline"
          >
            {row.description}
          </button>
          {!row.isActive ? (
            <span className="text-xs text-[var(--ps-text-secondary)]">
              Inactivo
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: "priceDivisas",
      header: "PVP Divisas",
      align: "right",
      cellClassName:
        "ps-tabular whitespace-nowrap font-medium text-[var(--ps-text)]",
      render: (row) => formatOptionalUsd(row.priceDivisas),
    },
    {
      key: "priceReferencial",
      header: "PVP Referencial",
      align: "right",
      cellClassName:
        "ps-tabular whitespace-nowrap font-medium text-[var(--ps-text)]",
      render: (row) => formatOptionalUsd(row.priceReferencial),
    },
    {
      key: "priceStatus",
      header: "Estado de precios",
      render: (row) => (
        <Badge variant={getPriceStatusVariant(row.priceStatus)}>
          {getPriceStatusLabel(row.priceStatus)}
        </Badge>
      ),
    },
    {
      key: "actions",
      header: "Acciones",
      align: "right",
      render: (row) => (
        <div className="inline-flex justify-end">
          <IconActionButton
            label="Editar producto"
            onClick={() => onEditProduct(row)}
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          </IconActionButton>
        </div>
      ),
    },
  ];
}

export interface CategoriesManagerProps {
  initialCategories: CategoryManageItem[];
  initialSearch?: string;
}

export function CategoriesManagerSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando categorías" className="space-y-4">
      <Card layer={1} padding="lg" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <SkeletonField className="w-full max-w-md" labelClassName="w-28" />
          <Skeleton rounded="full" className="h-10 w-full sm:w-40" />
        </div>
        <SkeletonTable rows={6} columns={4} variant="category" />
      </Card>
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
  const { query: search, setQuery: setSearch } =
    useUrlSearchFilters(initialSearch);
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

      const data = (await res.json()) as {
        category?: CategoryManageItem;
        error?: string;
      };

      if (!res.ok || !data.category) {
        setFormError(data.error ?? "No se pudo guardar la categoría.");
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

      const data = (await res.json()) as {
        category?: CategoryManageItem;
        error?: string;
      };

      if (!res.ok || !data.category) {
        notify.error(data.error ?? "No se pudo cambiar el estado.");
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

  const columns: Array<DataTableColumn<CategoryManageItem>> = [
    {
      key: "name",
      header: "Categoría",
      cellClassName: "font-medium text-[var(--ps-text)]",
      render: (row) => (
        <button
          type="button"
          onClick={() => openCategoryDetails(row)}
          aria-label={`Ver productos de ${row.name}`}
          className="cursor-pointer text-left font-medium text-[var(--ps-text)] hover:text-[var(--ps-accent)] hover:underline"
        >
          {row.name}
        </button>
      ),
    },
    {
      key: "productCount",
      header: "Productos",
      align: "right",
      cellClassName: "ps-tabular text-sm text-[var(--ps-text-secondary)]",
      render: (row) => row.productCount,
    },
    {
      key: "isActive",
      header: "Estado",
      render: (row) => (
        <Badge variant={row.isActive ? "success" : "danger"}>
          {row.isActive ? "Activa" : "Inactiva"}
        </Badge>
      ),
    },
    {
      key: "actions",
      header: "Acciones",
      align: "right",
      render: (row) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <IconActionButton
            label="Editar categoría"
            onClick={() => openEditModal(row)}
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          </IconActionButton>
          <IconActionButton
            label={row.isActive ? "Desactivar categoría" : "Reactivar categoría"}
            variant={row.isActive ? "danger" : "outline"}
            onClick={() => handleRequestToggleStatus(row)}
          >
            <Power className="h-3.5 w-3.5" aria-hidden="true" />
          </IconActionButton>
        </div>
      ),
    },
  ];

  const categoryProductColumns = React.useMemo(
    () =>
      buildCategoryProductColumns(
        (productId) => setDetailProductId(productId),
        (product) => {
          setEditingProduct(product);
          setProductFormOpen(true);
        }
      ),
    []
  );

  const closeProductForm = () => {
    setProductFormOpen(false);
    setEditingProduct(null);
  };

  return (
    <div className="space-y-4">
      <Card layer={1} padding="lg" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="w-full max-w-md">
            <Input
              label="Buscar categoría"
              placeholder="Filtrar por nombre…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
            />
          </div>
          <Button className="w-full sm:w-auto" onClick={openCreateModal}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nueva categoría
          </Button>
        </div>

        <DataTable
          data={filtered}
          columns={columns}
          keyExtractor={(row) => row.id}
          onRowClick={openCategoryDetails}
          rowActionLabel={(row) => `Ver productos de ${row.name}`}
          emptyTitle="Sin categorías registradas"
          emptyDescription="Crea la primera categoría para organizar el catálogo de productos."
          renderMobileCard={(row) => (
            <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--ps-text)]">
                    <Tag className="h-3.5 w-3.5 text-[var(--ps-text-secondary)]" />
                    <button
                      type="button"
                      onClick={() => openCategoryDetails(row)}
                      className="cursor-pointer text-left hover:text-[var(--ps-accent)] hover:underline"
                    >
                      {row.name}
                    </button>
                  </p>
                  <p className="mt-1 text-xs text-[var(--ps-text-secondary)] ps-tabular">
                    {row.productCount} producto
                    {row.productCount === 1 ? "" : "s"}
                  </p>
                </div>
                <Badge variant={row.isActive ? "success" : "danger"}>
                  {row.isActive ? "Activa" : "Inactiva"}
                </Badge>
              </div>
              <div className="mt-3 flex items-center justify-end gap-2 border-t border-[var(--ps-border)] pt-2.5">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openEditModal(row)}
                >
                  Editar
                </Button>
                <Button
                  variant={row.isActive ? "danger" : "outline"}
                  size="sm"
                  onClick={() => handleRequestToggleStatus(row)}
                >
                  {row.isActive ? "Desactivar" : "Reactivar"}
                </Button>
              </div>
            </div>
          )}
        />
      </Card>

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
        open={Boolean(detailCategory)}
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
        size="2xl"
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
            <DataTable
              data={detailProducts.items}
              columns={categoryProductColumns}
              keyExtractor={(row) => row.id}
              comfortableRows
            />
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
