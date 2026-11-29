"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Pencil, Plus, Search, UserCheck, UserX } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  Input,
  Pagination,
  Select,
  SkeletonTable,
  SkeletonText,
  type DataTableColumn,
} from "@/src/components/ui";
import { formatDateVe } from "@/src/lib/dates";
import { getRoleLabel } from "@/src/lib/auth/permissions";
import { notify } from "@/src/lib/notify";
import { buildPaginationQueryString } from "@/src/lib/pagination";
import type { UserListItem, UsersListResponse } from "@/src/lib/users/queries";
import { UserFormModal } from "./user-modals";

export interface UsersListProps {
  initialData: UsersListResponse;
  currentUserId: string;
}

export function UsersListSkeleton() {
  return (
    <Card layer={1} padding="lg" className="space-y-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="md:col-span-6">
          <SkeletonText lines={1} />
        </div>
        <div className="md:col-span-3">
          <SkeletonText lines={1} />
        </div>
        <div className="md:col-span-3">
          <SkeletonText lines={1} />
        </div>
      </div>
      <SkeletonTable rows={5} columns={5} />
    </Card>
  );
}

function ActionIconButton({
  label,
  variant = "outline",
  onClick,
  children,
}: {
  label: string;
  variant?: "outline" | "danger" | "secondary";
  onClick: () => void;
  children: React.ReactNode;
}) {
  const variantClasses =
    variant === "danger"
      ? "border-[var(--ps-danger-border)] bg-[var(--ps-danger-bg)] text-[var(--ps-danger-text)] hover:bg-[#fbdada]"
      : variant === "secondary"
        ? "bg-[var(--ps-teal-700)] text-white hover:bg-[var(--ps-teal-800)] border-transparent"
        : "border-[var(--ps-border)] bg-white text-[var(--ps-text)] hover:bg-[var(--ps-surface-subtle)]";

  return (
    <div className="group relative inline-flex">
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        className={`ps-pressable inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border shadow-xs transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ps-teal-700)] ${variantClasses}`}
      >
        {children}
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute right-full top-1/2 z-30 mr-2 -translate-y-1/2 translate-x-1 whitespace-nowrap rounded-full bg-[#111D24] px-2.5 py-1 text-[11px] font-medium text-white opacity-0 shadow-md transition duration-150 group-hover:translate-x-0 group-hover:opacity-100 group-focus-within:translate-x-0 group-focus-within:opacity-100"
      >
        {label}
      </span>
    </div>
  );
}

// Listado paginado de usuarios con gestión completa para administrador (1.6 y 1.7)
export function UsersList({ initialData, currentUserId }: UsersListProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = React.useTransition();

  const [query, setQuery] = React.useState(initialData.filters.q);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editingUser, setEditingUser] = React.useState<UserListItem | null>(null);
  const [toggleTarget, setToggleTarget] = React.useState<UserListItem | null>(null);
  const [toggling, setToggling] = React.useState(false);

  const applyFilter = React.useCallback(
    (updates: Record<string, string | null>) => {
      const qs = buildPaginationQueryString(searchParams, updates);
      startTransition(() => {
        router.replace(qs ? `${pathname}?${qs}` : pathname);
      });
    },
    [pathname, router, searchParams]
  );

  // Debounce breve al escribir para no saturar el servidor
  React.useEffect(() => {
    const trimmed = query.trim();
    if (trimmed === initialData.filters.q) return;
    const timer = window.setTimeout(() => {
      applyFilter({ q: trimmed || null });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query, initialData.filters.q, applyFilter]);

  function refreshList() {
    startTransition(() => {
      router.refresh();
    });
  }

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
      refreshList();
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
            <ActionIconButton
              label="Editar usuario"
              onClick={() => setEditingUser(u)}
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </ActionIconButton>
            {!isSelf && (
              <ActionIconButton
                label={u.isActive ? "Desactivar cuenta" : "Reactivar cuenta"}
                variant={u.isActive ? "danger" : "secondary"}
                onClick={() => setToggleTarget(u)}
              >
                {u.isActive ? (
                  <UserX className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <UserCheck className="h-4 w-4" aria-hidden="true" />
                )}
              </ActionIconButton>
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
          <SkeletonTable rows={4} columns={5} />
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

      {createOpen && (
        <UserFormModal
          open
          mode="create"
          currentUserId={currentUserId}
          onClose={() => setCreateOpen(false)}
          onSaved={refreshList}
        />
      )}

      {editingUser && (
        <UserFormModal
          key={editingUser.id}
          open
          mode="edit"
          user={editingUser}
          currentUserId={currentUserId}
          onClose={() => setEditingUser(null)}
          onSaved={refreshList}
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
      />
    </>
  );
}
