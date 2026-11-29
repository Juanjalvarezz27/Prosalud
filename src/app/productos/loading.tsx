import { ProductsListSkeleton } from "@/src/components/catalog/products-list";

export default function ProductosLoading() {
  return (
    <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
      <ProductsListSkeleton />
    </div>
  );
}
