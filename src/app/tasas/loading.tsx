import { BcvRatesSkeleton } from "@/src/components/bcv/bcv-rates-list";

export default function TasasLoading() {
  return (
    <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
      <BcvRatesSkeleton />
    </div>
  );
}
