import { AuditListSkeleton } from "@/src/components/audit/audit-list";

export default function AuditoriaLoading() {
  return (
    <div className="ps-canvas min-h-screen w-full p-4 sm:p-6">
      <AuditListSkeleton />
    </div>
  );
}
