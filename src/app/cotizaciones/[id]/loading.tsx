import { QuoteDetailSkeleton } from "@/src/components/quotes/quote-detail-view";

export default function CotizacionDetalleLoading() {
  return (
    <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
      <QuoteDetailSkeleton />
    </div>
  );
}
