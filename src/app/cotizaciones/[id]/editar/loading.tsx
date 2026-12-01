import { QuoteBuilderSkeleton } from "@/src/components/quotes/quote-builder";

export default function EditarCotizacionLoading() {
  return (
    <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
      <QuoteBuilderSkeleton />
    </div>
  );
}
