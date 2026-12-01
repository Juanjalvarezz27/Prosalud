import { QuotesListSkeleton } from "@/src/components/quotes/quotes-list";

export default function CotizacionesLoading() {
  return (
    <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
      <QuotesListSkeleton />
    </div>
  );
}
