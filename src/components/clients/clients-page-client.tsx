"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, Plus } from "lucide-react";
import { AppShell } from "@/src/components/layout/app-shell";
import { ClientsList } from "./clients-list";
import { ClientFormModal } from "./client-form-modal";
import { ClientImportClient } from "./client-import-client";
import { Button, Modal } from "@/src/components/ui";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import type { ClientListResponse } from "@/src/lib/clients/queries";

interface ClientsPageClientProps {
  initialData: ClientListResponse;
  canCreate: boolean;
  canManage: boolean;
  canCreatePayment?: boolean;
  bcvIndicator?: BcvIndicatorData;
  userName: string;
  userRole: "admin" | "trabajador";
}

export function ClientsPageClient({
  initialData,
  canCreate,
  canManage,
  canCreatePayment,
  bcvIndicator,
  userName,
  userRole,
}: ClientsPageClientProps) {
  const router = useRouter();
  const [newClientOpen, setNewClientOpen] = React.useState(false);
  const [importModalOpen, setImportModalOpen] = React.useState(false);
  const [refreshToken, setRefreshToken] = React.useState(0);

  const handleClientsChanged = () => {
    setRefreshToken((current) => current + 1);
    router.refresh();
  };

  const headerActions =
    canCreate || canManage ? (
      <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-end">
        {canManage ? (
          <Button
            variant="outline"
            size="sm"
            className="w-full sm:w-auto"
            onClick={() => setImportModalOpen(true)}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
            Importar Excel
          </Button>
        ) : null}
        {canCreate ? (
          <Button
            size="sm"
            className="w-full sm:w-auto"
            onClick={() => setNewClientOpen(true)}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nuevo cliente
          </Button>
        ) : null}
      </div>
    ) : null;

  return (
    <AppShell
      title="Clientes"
      subtitle="Directorio de clientes, RIF y contacto WhatsApp"
      headerActions={headerActions}
      bcvIndicator={bcvIndicator}
      userName={userName}
      userRole={userRole}
    >
      <ClientsList
        key={refreshToken}
        initialData={initialData}
        canCreate={canCreate}
        canManage={canManage}
        canCreatePayment={canCreatePayment}
        bcvRate={bcvIndicator?.hasRate ? bcvIndicator.value : null}
        bcvIndicator={bcvIndicator}
      />

      {canCreate ? (
        <ClientFormModal
          open={newClientOpen}
          onClose={() => setNewClientOpen(false)}
          onSaved={handleClientsChanged}
        />
      ) : null}

      {canManage ? (
        <Modal
          open={importModalOpen}
          onClose={() => setImportModalOpen(false)}
          title="Importar clientes"
          description="Carga masiva desde Excel con vista previa y control de duplicados"
          titleIcon={<FileSpreadsheet className="h-5 w-5" aria-hidden="true" />}
          size="2xl"
        >
          <ClientImportClient
            inModal
            onClose={() => setImportModalOpen(false)}
            onImported={handleClientsChanged}
          />
        </Modal>
      ) : null}
    </AppShell>
  );
}
