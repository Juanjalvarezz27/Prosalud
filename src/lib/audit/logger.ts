import { prisma } from "@/src/lib/prisma";
import type { Prisma } from "@/src/generated/prisma/client";

export interface AuditActor {
  id: string;
  name: string;
}

export interface RecordAuditParams {
  actor: AuditActor;
  action: string;
  entity: string;
  entityId?: string | null;
  detail: string;
  metadata?: Prisma.InputJsonValue;
  tx?: Prisma.TransactionClient;
}

// Registra una acción sensible en AuditLog (acepta cliente transaccional opcional)
export async function recordAudit({
  actor,
  action,
  entity,
  entityId,
  detail,
  metadata,
  tx,
}: RecordAuditParams): Promise<void> {
  const client = tx ?? prisma;
  await client.auditLog.create({
    data: {
      action: action.slice(0, 60),
      entity: entity.slice(0, 60),
      entityId: entityId ? entityId.slice(0, 80) : null,
      detail: detail.slice(0, 500),
      metadata,
      actorId: actor.id,
      actorName: actor.name.slice(0, 100),
    },
  });
}
