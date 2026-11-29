import { ClientDetailSkeleton } from "@/src/components/clients/client-detail-view";

export default function ClienteDetailLoading() {
  return (
    <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
      <ClientDetailSkeleton />
    </div>
  );
}
