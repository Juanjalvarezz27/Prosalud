"use client";

import * as React from "react";
import { FileText, Plus } from "lucide-react";
import { AppShell } from "@/src/components/layout/app-shell";
import { Button, Modal } from "@/src/components/ui";
import { QuoteBuilder } from "./quote-builder";
import { QuotesList } from "./quotes-list";
import type { QuoteListResponse } from "@/src/lib/quotes/queries";
import type { ClientListItem } from "@/src/lib/clients/queries";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";

export interface QuotesPageClientProps {
  initialData: QuoteListResponse;
  initialSelectedQuoteId?: string | null;
  initialClient?: ClientListItem | null;
  initialOpenCreate?: boolean;
  canCreateQuote: boolean;
  canDeleteQuote: boolean;
  canCreateClient: boolean;
  bcvIndicator?: BcvIndicatorData;
  userName?: string;
  userRole?: "admin" | "trabajador";
}

export function QuotesPageClient({
  initialData,
  initialSelectedQuoteId = null,
  initialClient = null,
  initialOpenCreate = false,
  canCreateQuote,
  canDeleteQuote,
  canCreateClient,
  bcvIndicator,
  userName,
  userRole = "admin",
}: QuotesPageClientProps) {
  const canOpenCreateModal = Boolean(canCreateQuote && bcvIndicator);
  const [preselectedClient, setPreselectedClient] = React.useState<ClientListItem | null>(
    initialClient
  );
  const [createQuoteOpen, setCreateQuoteOpen] = React.useState(
    Boolean((initialOpenCreate || initialClient) && canOpenCreateModal)
  );
  const [selectedQuoteId, setSelectedQuoteId] = React.useState<string | null>(
    initialSelectedQuoteId
  );

  return (
    <AppShell
      title="Cotizaciones"
      subtitle="Presupuestos con vigencia de 7 días y doble totalización"
      bcvIndicator={bcvIndicator}
      userName={userName}
      userRole={userRole}
      headerActions={
        canOpenCreateModal ? (
          <Button
            size="sm"
            variant="primary"
            className="gap-1.5 shadow-sm"
            onClick={() => setCreateQuoteOpen(true)}
          >
            <Plus className="h-4 w-4" />
            <span>Nueva cotización</span>
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-6">
        <QuotesList
          data={initialData}
          selectedQuoteId={selectedQuoteId}
          onSelectQuoteId={setSelectedQuoteId}
          canCreateQuote={canCreateQuote}
          canDeleteQuote={canDeleteQuote}
          canCreateClient={canCreateClient}
          bcvIndicator={bcvIndicator}
          onCreateQuote={
            canOpenCreateModal ? () => setCreateQuoteOpen(true) : undefined
          }
        />
      </div>

      {canOpenCreateModal && bcvIndicator ? (
        <Modal
          open={createQuoteOpen}
          onClose={() => {
            setCreateQuoteOpen(false);
            setPreselectedClient(null);
          }}
          title="Nueva cotización"
          description="Agrega productos, selecciona un cliente y revisa los totales antes de guardarla."
          titleIcon={<FileText className="h-5 w-5" aria-hidden="true" />}
          size="wide"
        >
          <QuoteBuilder
            mode="create"
            inModal
            initialClient={preselectedClient}
            onSaved={(quote) => {
              setCreateQuoteOpen(false);
              setPreselectedClient(null);
              setSelectedQuoteId(quote.id);
            }}
            onCreated={() => {
              setCreateQuoteOpen(false);
              setPreselectedClient(null);
            }}
            canCreateClient={canCreateClient}
            bcvIndicator={bcvIndicator}
            userName={userName}
            userRole={userRole}
          />
        </Modal>
      ) : null}
    </AppShell>
  );
}
