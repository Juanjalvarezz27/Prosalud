import { ProductDetailSkeleton } from "@/src/components/catalog/product-detail-card";

export default function ProductoDetalleLoading() {
  return (
    <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
      <ProductDetailSkeleton />
    </div>
  );
}
