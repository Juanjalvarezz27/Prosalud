import { UsersListSkeleton } from "@/src/components/users/users-list";

export default function UsuariosLoading() {
  return (
    <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
      <UsersListSkeleton />
    </div>
  );
}
