import { Skeleton } from "@/src/components/ui";

export function DashboardSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Cargando panel principal"
      className="ps-canvas min-h-screen w-full space-y-4 p-4 sm:p-6"
    >
      <div className="ps-layer-2 space-y-3 rounded-[var(--ps-radius-xl)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Skeleton className="h-5 w-48" />
          <div className="flex gap-2">
            <Skeleton rounded="full" className="h-8 w-28" />
            <Skeleton rounded="full" className="h-8 w-28" />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Skeleton rounded="full" className="h-8 w-24" />
          <Skeleton rounded="full" className="h-8 w-28" />
          <Skeleton rounded="full" className="h-8 w-32" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="ps-layer-2 space-y-3 rounded-[var(--ps-radius-xl)] p-4"
          >
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-8 w-32" />
            <Skeleton className="h-5 w-40" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="ps-layer-1 space-y-4 rounded-[var(--ps-radius-xl)] p-5 lg:col-span-7">
          <Skeleton className="h-5 w-52" />
          <Skeleton className="h-44 w-full rounded-2xl" />
        </div>
        <div className="ps-layer-1 space-y-3 rounded-[var(--ps-radius-xl)] p-5 lg:col-span-5">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-14 w-full rounded-2xl" />
          <Skeleton className="h-14 w-full rounded-2xl" />
          <Skeleton className="h-14 w-full rounded-2xl" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <div
            key={index}
            className="ps-layer-1 space-y-3 rounded-[var(--ps-radius-xl)] p-5"
          >
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-11 w-full rounded-xl" />
            <Skeleton className="h-11 w-full rounded-xl" />
            <Skeleton className="h-11 w-full rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}
