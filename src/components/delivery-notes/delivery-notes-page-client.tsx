"use client";

import * as React from "react";
import { FileText, Plus } from "lucide-react";
import { AppShell } from "@/src/components/layout/app-shell";
import { Button, Modal } from "@/src/components/ui";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import type { DeliveryNoteListResponse } from "@/src/lib/delivery-notes/queries";
import { DeliveryNoteBuilder } from "./delivery-note-builder";
import { DeliveryNotesList } from "./delivery-notes-list";

export interface DeliveryNotesPageClientProps {
  initialData: DeliveryNoteListResponse;
  initialSelectedNoteId?: string | null;
  canCreateNote: boolean;
  canVoidNote: boolean;
  canCreatePayment?: boolean;
  canCreateClient: boolean;
  bcvIndicator?: BcvIndicatorData;
  userName?: string;
  userRole?: "admin" | "trabajador";
}

export function DeliveryNotesPageClient({
  initialData,
  initialSelectedNoteId = null,
  canCreateNote,
  canVoidNote,
  canCreatePayment = false,
  canCreateClient,
  bcvIndicator,
  userName,
  userRole = "admin",
}: DeliveryNotesPageClientProps) {
  const [createOpen, setCreateOpen] = React.useState(false);
  const [selectedNoteId, setSelectedNoteId] = React.useState<string | null>(
    initialSelectedNoteId
  );
  const canOpenCreateModal = Boolean(canCreateNote && bcvIndicator);

  return (
    <AppShell
      title="Notas de entrega"
      subtitle="Notas formales emitidas con cliente registrado, saldo referencial y vigencia"
      bcvIndicator={bcvIndicator}
      userName={userName}
      userRole={userRole}
      headerActions={
        canOpenCreateModal ? (
          <Button
            size="sm"
            variant="primary"
            className="gap-1.5 shadow-sm"
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="h-4 w-4" />
            <span>Nueva nota directa</span>
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-6">
        <DeliveryNotesList
          data={initialData}
          selectedNoteId={selectedNoteId}
          onSelectNoteId={setSelectedNoteId}
          canCreateNote={canCreateNote}
          canVoidNote={canVoidNote}
          canCreatePayment={canCreatePayment}
          bcvIndicator={bcvIndicator}
          onCreateNote={canOpenCreateModal ? () => setCreateOpen(true) : undefined}
        />
      </div>

      {canOpenCreateModal && bcvIndicator ? (
        <Modal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          title="Nueva nota de entrega"
          description="1) Selecciona o registra el cliente formal, 2) agrega productos y 3) emite la nota."
          titleIcon={<FileText className="h-5 w-5" aria-hidden="true" />}
          size="wide"
        >
          <DeliveryNoteBuilder
            onCreated={(noteId) => {
              setCreateOpen(false);
              setSelectedNoteId(noteId);
            }}
            canCreateClient={canCreateClient}
            bcvIndicator={bcvIndicator}
          />
        </Modal>
      ) : null}
    </AppShell>
  );
}
