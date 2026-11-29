"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Pencil, Plus, Power, Search, Tag } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  DataTable,
  IconActionButton,
  Input,
  Modal,
  SkeletonTable,
  SkeletonText,
  type DataTableColumn,
} from "@/src/components/ui";
import { notify } from "@/src/lib/notify";
import type { CategoryManageItem } from "@/src/lib/catalog/queries";

export interface CategoriesManagerProps {
  initialCategories: CategoryManageItem[];
}

export function CategoriesManagerSkeleton() {
  return (
    <Card layer={1} padding="lg" className="space-y-4">
      <SkeletonText lines={1} className="max-w-xs" />
      <SkeletonTable rows={6} columns={4} />
    </Card>
  );
}

// Gestión CRUD de categorías exclusiva para administrador (3.4)
export function CategoriesManager({
  initialCategories,
}: CategoriesManagerProps) {
  const router = useRouter();
  const [categories, setCategories] =
    React.useState<CategoryManageItem[]>(initialCategories);
  const [search, setSearch] = React.useState("");
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<CategoryManageItem | null>(null);
  const [nameInput, setNameInput] = React.useState("");
  const [formError, setFormError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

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
    const nextActive = !category.isActive;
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
      router.refresh();
    } catch {
      notify.error("Error de conexión al actualizar la categoría.");
    }
  };

  const columns: Array<DataTableColumn<CategoryManageItem>> = [
    {
      key: "name",
      header: "Categoría",
      cellClassName: "font-medium text-[var(--ps-text)]",
      render: (row) => row.name,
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
            onClick={() => void handleToggleStatus(row)}
          >
            <Power className="h-3.5 w-3.5" aria-hidden="true" />
          </IconActionButton>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/productos"
          className="ps-pressable inline-flex items-center gap-1.5 rounded-full border border-[var(--ps-border)] bg-white px-3.5 py-2 text-xs font-medium text-[var(--ps-text)] shadow-xs transition hover:bg-[var(--ps-surface-subtle)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Volver al catálogo
        </Link>

        <Button onClick={openCreateModal}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Nueva categoría
        </Button>
      </div>

      <Card layer={1} padding="lg" className="space-y-4">
        <div className="max-w-md">
          <Input
            label="Buscar categoría"
            placeholder="Filtrar por nombre…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
        </div>

        <DataTable
          data={filtered}
          columns={columns}
          keyExtractor={(row) => row.id}
          emptyTitle="Sin categorías registradas"
          emptyDescription="Crea la primera categoría para organizar el catálogo de productos."
          renderMobileCard={(row) => (
            <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--ps-text)]">
                    <Tag className="h-3.5 w-3.5 text-[var(--ps-text-secondary)]" />
                    {row.name}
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
                  onClick={() => void handleToggleStatus(row)}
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
    </div>
  );
}
