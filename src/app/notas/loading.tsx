import { DeliveryNotesListSkeleton } from "@/src/components/delivery-notes/delivery-notes-list";

export default function NotasLoading() {
  return (
    <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
      <DeliveryNotesListSkeleton />
    </div>
  );
}
