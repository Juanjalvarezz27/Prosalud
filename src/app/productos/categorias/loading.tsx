import { CategoriesManagerSkeleton } from "@/src/components/catalog/categories-manager";

export default function CategoriasLoading() {
  return (
    <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
      <CategoriesManagerSkeleton />
    </div>
  );
}
