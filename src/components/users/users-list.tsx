"use client";

import * as React from "react";
import { Pencil, Plus, Search, UserCheck, UserX } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  IconActionButton,
  Input,
  Pagination,
  Select,
  Skeleton,
  SkeletonField,
  SkeletonPagination,
  SkeletonTable,
  type DataTableColumn,
} from "@/src/components/ui";
import { formatDateVe } from "@/src/lib/dates";
import { getRoleLabel } from "@/src/lib/auth/permissions";
import { notify } from "@/src/lib/notify";
import { useUrlSearchFilters } from "@/src/hooks/use-url-filters";
import type { UserListItem, UsersListResponse } from "@/src/lib/users/queries";
import { UserFormModal } from "./user-modals";

export interface UsersListProps {
  initialData: UsersListResponse;
  currentUserId: string;
}

export function UsersListSkeleton() {
  return (
    <Card layer={1} padding="lg" className="space-y-4" aria-busy="true" aria-label="Cargando usuarios">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-4 w-56" />
        <Skeleton rounded="full" className="h-11 w-40" />
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <SkeletonField className="md:col-span-6" labelClassName="w-28" />
        <SkeletonField className="md:col-span-3" labelClassName="w-12" />
        <SkeletonField className="md:col-span-3" labelClassName="w-16" />
      </div>
      <SkeletonTable rows={5} columns={5} variant="user" />
      <SkeletonPagination />
    </Card>
  );
}

// Listado paginado de usuarios con gestión completa para administrador (1.6 y 1.7)
export function UsersList({ initialData, currentUserId }: UsersListProps) {
  const { query, setQuery, isPending, applyFilter, refresh } =
    useUrlSearchFilters(initialData.filters.q);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [editingUser, setEditingUser] = React.useState<UserListItem | null>(null);
  const [toggleTarget, setToggleTarget] = React.useState<UserListItem | null>(null);
  const [toggling, setToggling] = React.useState(false);

  async function handleConfirmToggle() {
    if (!toggleTarget) return;
    setToggling(true);
    const nextActive = !toggleTarget.isActive;
    try {
      const res = await fetch(`/api/users/${toggleTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_status",
          isActive: nextActive,
        }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        notify.error(data?.error ?? "No se pudo cambiar el estado del usuario.");
        return;
      }

      notify.success(
        nextActive
          ? `${toggleTarget.name} fue reactivado`
          : `${toggleTarget.name} fue desactivado`
      );
      setToggleTarget(null);
      refresh();
    } catch {
      notify.error("Error de conexión. Intenta nuevamente.");
    } finally {
      setToggling(false);
    }
  }

  const columns: Array<DataTableColumn<UserListItem>> = [
    {
      key: "name",
      header: "Usuario",
      render: (u) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="font-semibold text-[var(--ps-text)]">{u.name}</p>
            {u.id === currentUserId && (
              <Badge variant="neutral">Tú</Badge>
            )}
          </div>
          <p className="text-xs text-[var(--ps-text-secondary)]">{u.email}</p>
        </div>
      ),
    },
    {
      key: "role",
      header: "Rol",
      render: (u) => (
        <Badge variant={u.role === "ADMIN" ? "info" : "neutral"}>
          {getRoleLabel(u.role)}
        </Badge>
      ),
    },
    {
      key: "isActive",
      header: "Estado",
      render: (u) => (
        <Badge variant={u.isActive ? "success" : "danger"}>
          {u.isActive ? "Activo" : "Inactivo"}
        </Badge>
      ),
    },
    {
      key: "createdAt",
      header: "Registrado",
      cellClassName: "ps-tabular text-xs text-[var(--ps-text-secondary)]",
      render: (u) => formatDateVe(u.createdAt),
    },
    {
      key: "actions",
      header: "Acciones",
      align: "right",
      render: (u) => {
        const isSelf = u.id === currentUserId;
        return (
          <div className="inline-flex items-center justify-end gap-2">
            <IconActionButton
              label="Editar usuario"
              onClick={() => setEditingUser(u)}
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </IconActionButton>
            {!isSelf && (
              <IconActionButton
                label={u.isActive ? "Desactivar cuenta" : "Reactivar cuenta"}
                variant={u.isActive ? "danger" : "secondary"}
                onClick={() => setToggleTarget(u)}
              >
                {u.isActive ? (
                  <UserX className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <UserCheck className="h-4 w-4" aria-hidden="true" />
                )}
              </IconActionButton>
            )}
          </div>
        );
      },
    },
  ];

  const hasFilters = Boolean(
    initialData.filters.q || initialData.filters.role || initialData.filters.status
  );

  return (
    <>
      <Card layer={1} padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-medium text-[var(--ps-text-secondary)]">
            Cuentas registradas en el sistema
          </p>
          <Button
            variant="primary"
            size="md"
            onClick={() => setCreateOpen(true)}
            className="w-full sm:w-auto"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nuevo usuario
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-6">
            <Input
              label="Buscar usuario"
              placeholder="Nombre o correo electrónico…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              leftIcon={<Search className="h-4 w-4" aria-hidden="true" />}
            />
          </div>
          <div className="md:col-span-3">
            <Select
              label="Rol"
              value={initialData.filters.role}
              onChange={(e) => applyFilter({ role: e.target.value || null })}
              options={[
                { value: "", label: "Todos los roles" },
                { value: "ADMIN", label: "Administrador" },
                { value: "TRABAJADOR", label: "Trabajador" },
              ]}
            />
          </div>
          <div className="md:col-span-3">
            <Select
              label="Estado"
              value={initialData.filters.status}
              onChange={(e) => applyFilter({ status: e.target.value || null })}
              options={[
                { value: "", label: "Todos" },
                { value: "active", label: "Activos" },
                { value: "inactive", label: "Inactivos" },
              ]}
            />
          </div>
        </div>

        {isPending ? (
          <SkeletonTable rows={4} columns={5} variant="user" />
        ) : (
          <DataTable
            data={initialData.items}
            columns={columns}
            keyExtractor={(u) => u.id}
            emptyTitle="No se encontraron usuarios"
            emptyDescription={
              hasFilters
                ? "Prueba limpiando los filtros o cambiando el texto de búsqueda."
                : "Aún no hay usuarios registrados."
            }
            emptyAction={
              hasFilters ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setQuery("");
                    applyFilter({ q: null, role: null, status: null });
                  }}
                >
                  Limpiar filtros
                </Button>
              ) : undefined
            }
            renderMobileCard={(u) => {
              const isSelf = u.id === currentUserId;
              return (
                <div className="ps-layer-1 space-y-3 rounded-[var(--ps-radius-lg)] p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-[var(--ps-text)]">
                          {u.name}
                        </p>
                        {isSelf && <Badge variant="neutral">Tú</Badge>}
                      </div>
                      <p className="truncate text-xs text-[var(--ps-text-secondary)]">
                        {u.email}
                      </p>
                    </div>
                    <Badge variant={u.isActive ? "success" : "danger"}>
                      {u.isActive ? "Activo" : "Inactivo"}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <Badge variant={u.role === "ADMIN" ? "info" : "neutral"}>
                      {getRoleLabel(u.role)}
                    </Badge>
                    <span className="text-[var(--ps-text-secondary)] ps-tabular">
                      {formatDateVe(u.createdAt)}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2 border-t border-[var(--ps-border)] pt-2.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingUser(u)}
                      className="flex-1"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Editar
                    </Button>
                    {!isSelf && (
                      <Button
                        variant={u.isActive ? "danger" : "secondary"}
                        size="sm"
                        onClick={() => setToggleTarget(u)}
                        className="flex-1"
                      >
                        {u.isActive ? "Desactivar" : "Reactivar"}
                      </Button>
                    )}
                  </div>
                </div>
              );
            }}
          />
        )}

        <Pagination pagination={initialData.pagination} itemLabel="usuarios" />
      </Card>

      <UserFormModal
        open={createOpen}
        mode="create"
        currentUserId={currentUserId}
        onClose={() => setCreateOpen(false)}
        onSaved={refresh}
      />

      {editingUser && (
        <UserFormModal
          key={editingUser.id}
          open
          mode="edit"
          user={editingUser}
          currentUserId={currentUserId}
          onClose={() => setEditingUser(null)}
          onSaved={refresh}
        />
      )}

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => !toggling && setToggleTarget(null)}
        onConfirm={handleConfirmToggle}
        loading={toggling}
        variant={toggleTarget?.isActive ? "danger" : "primary"}
        title={
          toggleTarget?.isActive
            ? `¿Desactivar a ${toggleTarget.name}?`
            : `¿Reactivar a ${toggleTarget?.name ?? "usuario"}?`
        }
        description={
          toggleTarget?.isActive
            ? "No podrá iniciar sesión ni mantener su sesión abierta en ningún dispositivo."
            : "El usuario podrá volver a ingresar al sistema con sus credenciales."
        }
        confirmLabel={toggleTarget?.isActive ? "Sí, desactivar" : "Sí, reactivar"}
        confirmationPhrase={toggleTarget?.isActive ? "DESACTIVAR" : undefined}
      />
    </>
  );
}
