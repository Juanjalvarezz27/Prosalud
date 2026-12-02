import { ReceivablesSkeleton } from "@/src/components/receivables/receivables-client";

export default function CobranzaLoading() {
  return (
    <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
      <ReceivablesSkeleton />
    </div>
  );
}
