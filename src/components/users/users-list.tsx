"use client";

import * as React from "react";
import {
  CalendarDays,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
  UserRound,
  UserX,
} from "lucide-react";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  Pagination,
  Select,
  Skeleton,
  SkeletonField,
  SkeletonPagination,
} from "@/src/components/ui";
import { formatDateVe } from "@/src/lib/dates";
import { getRoleLabel } from "@/src/lib/auth/permissions";
import { formatNumberVe } from "@/src/lib/format";
import { notify } from "@/src/lib/notify";
import { useUrlSearchFilters } from "@/src/hooks/use-url-filters";
import type { UserListItem, UsersListResponse } from "@/src/lib/users/queries";
import { UserFormModal } from "./user-modals";

export interface UsersListProps {
  initialData: UsersListResponse;
  currentUserId: string;
}

function getUserInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
}

function UserCardsSkeleton() {
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 6 }, (_, index) => (
        <div
          key={index}
          className="rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-4 shadow-xs"
        >
          <div className="flex items-center gap-3">
            <Skeleton rounded="lg" className="h-11 w-11 shrink-0" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <Skeleton rounded="full" className="h-6 w-20 shrink-0" />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Skeleton rounded="lg" className="h-14 w-full" />
            <Skeleton rounded="lg" className="h-14 w-full" />
          </div>
          <div className="mt-4 flex gap-2 border-t border-[var(--ps-border)] pt-3">
            <Skeleton rounded="lg" className="h-9 flex-1" />
            <Skeleton rounded="lg" className="h-9 flex-1" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function UsersListSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Cargando usuarios">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Skeleton rounded="lg" className="h-12 w-12" />
          <div className="space-y-2">
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-3 w-32" />
          </div>
        </div>
        <Skeleton rounded="full" className="h-11 w-40" />
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <SkeletonField labelClassName="w-28" />
        <SkeletonField labelClassName="w-12" />
        <SkeletonField labelClassName="w-16" />
      </div>
      <UserCardsSkeleton />
      <SkeletonPagination />
    </div>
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

  const hasFilters = Boolean(
    initialData.filters.q || initialData.filters.role || initialData.filters.status
  );

  return (
    <>
      <div className="space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-12 min-w-12 items-center justify-center rounded-2xl bg-[var(--ps-teal-soft)] px-3 text-lg font-bold tabular-nums text-[var(--ps-teal-700)]">
              {formatNumberVe(initialData.pagination.total, 0)}
            </span>
            <div>
              <p className="text-sm font-semibold text-[var(--ps-text)]">
                {initialData.pagination.total === 1
                  ? "usuario registrado"
                  : "usuarios registrados"}
              </p>
              <p className="text-xs text-[var(--ps-text-secondary)]">
                Cuentas de acceso del equipo
              </p>
            </div>
          </div>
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

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div>
            <Input
              label="Buscar usuario"
              placeholder="Nombre o correo electrónico…"
              surface="white"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              leftIcon={<Search className="h-4 w-4" aria-hidden="true" />}
            />
          </div>
          <div>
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
          <div>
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
          <UserCardsSkeleton />
        ) : initialData.items.length === 0 ? (
          <EmptyState
            title="No se encontraron usuarios"
            description={
              hasFilters
                ? "Prueba limpiando los filtros o cambiando el texto de búsqueda."
                : "Aún no hay usuarios registrados."
            }
            action={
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
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {initialData.items.map((u) => {
              const isSelf = u.id === currentUserId;
              return (
                <article
                  key={u.id}
                  className="relative overflow-hidden rounded-[var(--ps-radius-lg)] border border-[var(--ps-border)] bg-white p-4 shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-[var(--ps-teal-border)] hover:shadow-md"
                >
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 top-0 h-1 ${
                      u.role === "ADMIN"
                        ? "bg-[var(--ps-teal-600)]"
                        : "bg-[var(--ps-green-600)]"
                    }`}
                  />
                  <div className="flex items-start gap-3">
                    <span
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border text-sm font-bold ${
                        u.role === "ADMIN"
                          ? "border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] text-[var(--ps-teal-800)]"
                          : "border-[var(--ps-green-border)] bg-[var(--ps-green-soft)] text-[var(--ps-green-800)]"
                      }`}
                    >
                      {getUserInitials(u.name)}
                    </span>
                    <div className="min-w-0 flex-1 pt-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h2 className="truncate text-sm font-semibold text-[var(--ps-text)]">
                          {u.name}
                        </h2>
                      </div>
                      <p className="mt-1 truncate text-xs text-[var(--ps-text-secondary)]">
                        {u.email}
                      </p>
                    </div>
                    <Badge
                      variant={u.isActive ? "success" : "danger"}
                      className="shrink-0"
                    >
                      {u.isActive ? "Activo" : "Inactivo"}
                    </Badge>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <div className="rounded-[var(--ps-radius-md)] bg-[var(--ps-surface-subtle)] p-3">
                      <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                        Rol
                      </p>
                      <Badge
                        variant={u.role === "ADMIN" ? "info" : "neutral"}
                        icon={
                          u.role === "ADMIN" ? (
                            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <UserRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )
                        }
                        className="mt-1.5"
                      >
                        {getRoleLabel(u.role)}
                      </Badge>
                    </div>
                    <div className="rounded-[var(--ps-radius-md)] bg-[var(--ps-surface-subtle)] p-3">
                      <p className="text-[11px] font-medium text-[var(--ps-text-secondary)]">
                        Registrado
                      </p>
                      <p className="mt-2 flex items-center gap-1.5 text-xs font-medium tabular-nums text-[var(--ps-text)]">
                        <CalendarDays className="h-3.5 w-3.5 shrink-0 text-[var(--ps-teal-700)]" aria-hidden="true" />
                        {formatDateVe(u.createdAt)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex gap-2 border-t border-[var(--ps-border)] pt-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingUser(u)}
                      className={isSelf ? "w-full" : "flex-1"}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Editar
                    </Button>
                    {!isSelf && (
                      <Button
                        type="button"
                        variant={u.isActive ? "danger" : "secondary"}
                        size="sm"
                        onClick={() => setToggleTarget(u)}
                        className="flex-1"
                      >
                        {u.isActive ? (
                          <>
                            <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                            Desactivar
                          </>
                        ) : (
                          <>
                            <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            Reactivar
                          </>
                        )}
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <Pagination pagination={initialData.pagination} itemLabel="usuarios" />
      </div>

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
