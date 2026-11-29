import * as React from "react";
import { AppShell } from "@/src/components/layout/app-shell";
import { AccessDenied } from "@/src/components/auth/access-denied";
import { UsersList, UsersListSkeleton } from "@/src/components/users/users-list";
import { checkPagePermission } from "@/src/lib/auth/current-user";
import { getBcvIndicatorData } from "@/src/lib/bcv/queries";
import { listUsersPaginated } from "@/src/lib/users/queries";

interface UsersPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function AuthorizedUsersContent({ searchParams }: UsersPageProps) {
  const [{ user, allowed, deniedMessage }, bcvIndicator] = await Promise.all([
    checkPagePermission("/usuarios", "users:manage"),
    getBcvIndicatorData(),
  ]);

  if (!allowed) {
    return (
      <AppShell
        title="Usuarios y Roles"
        subtitle="Administración de accesos del sistema (R12)"
        bcvIndicator={bcvIndicator}
        userName={user.name}
        userRole={user.role === "ADMIN" ? "admin" : "trabajador"}
      >
        <AccessDenied message={deniedMessage} />
      </AppShell>
    );
  }

  const resolvedParams = await searchParams;
  const initialData = await listUsersPaginated(resolvedParams);

  return (
    <AppShell
      title="Usuarios y Roles"
      subtitle="Administra las cuentas y permisos del equipo"
      bcvIndicator={bcvIndicator}
      userName={user.name}
      userRole="admin"
    >
      <UsersList initialData={initialData} currentUserId={user.id} />
    </AppShell>
  );
}

// Listado paginado de usuarios protegido por rol ADMIN en servidor (1.6)
export default function UsuariosPage({ searchParams }: UsersPageProps) {
  return (
    <React.Suspense
      fallback={
        <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
          <UsersListSkeleton />
        </div>
      }
    >
      <AuthorizedUsersContent searchParams={searchParams} />
    </React.Suspense>
  );
}
