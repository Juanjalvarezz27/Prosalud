import { ClientsListSkeleton } from "@/src/components/clients/clients-list";

export default function ClientesLoading() {
  return (
    <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
      <ClientsListSkeleton />
    </div>
  );
}
