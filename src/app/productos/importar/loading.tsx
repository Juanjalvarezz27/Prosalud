import { ProductImportSkeleton } from "@/src/components/catalog/product-import-client";

export default function ImportarProductosLoading() {
  return (
    <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
      <ProductImportSkeleton />
    </div>
  );
}
