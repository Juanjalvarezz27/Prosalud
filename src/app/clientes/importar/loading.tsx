import { ClientImportSkeleton } from "@/src/components/clients/client-import-client";

export default function ClientesImportarLoading() {
  return (
    <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
      <ClientImportSkeleton />
    </div>
  );
}
