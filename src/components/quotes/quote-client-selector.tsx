"use client";

import * as React from "react";
import {
  AlertTriangle,
  Check,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { ClientFormModal } from "@/src/components/clients/client-form-modal";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Skeleton,
} from "@/src/components/ui";
import { formatPhoneDisplay } from "@/src/lib/clients/normalize";
import type { ClientListItem, ClientListResponse } from "@/src/lib/clients/queries";
import { formatNumberVe } from "@/src/lib/format";
import { notify } from "@/src/lib/notify";

export interface QuoteClientSelectorProps {
  selectedClient: ClientListItem | null;
  onSelectClient: (client: ClientListItem | null) => void;
  quickClientName?: string;
  onQuickClientNameChange?: (name: string) => void;
  allowQuickClient?: boolean;
  title?: string;
  canCreateClient: boolean;
}

// Selector paginado en servidor, creación al vuelo y referencia rápida opcional (5.3 / S2)
export function QuoteClientSelector({
  selectedClient,
  onSelectClient,
  quickClientName = "",
  onQuickClientNameChange,
  allowQuickClient = true,
  title = "2. Cliente (opcional)",
  canCreateClient,
}: QuoteClientSelectorProps) {
  const [mode, setMode] = React.useState<"directory" | "new">(() =>
    allowQuickClient && !selectedClient && quickClientName.trim().length > 0
      ? "new"
      : "directory"
  );
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<ClientListItem[]>([]);
  const [page, setPage] = React.useState(1);
  const [hasNextPage, setHasNextPage] = React.useState(false);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [clientDebtInfo, setClientDebtInfo] = React.useState<{
    clientId: string;
    totalPendingRef: number;
    overdueCount: number;
  } | null>(null);
  const searchRequestId = React.useRef(0);

  // Al emitir notas formales (allowQuickClient === false), advertir si el cliente ya tiene deuda o vencidas
  React.useEffect(() => {
    if (allowQuickClient || !selectedClient) return;
    const controller = new AbortController();
    const targetClientId = selectedClient.id;

    fetch(`/api/clients/${targetClientId}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            accountSummary?: {
              totalPendingRef?: number;
              overdueCount?: number;
            };
          } | null
        ) => {
          if (controller.signal.aborted || !data?.accountSummary) return;
          setClientDebtInfo({
            clientId: targetClientId,
            totalPendingRef: Number(data.accountSummary.totalPendingRef ?? 0),
            overdueCount: Number(data.accountSummary.overdueCount ?? 0),
          });
        }
      )
      .catch(() => {
        // Aviso informativo no bloqueante
      });

    return () => controller.abort();
  }, [allowQuickClient, selectedClient]);

  const fetchClients = React.useCallback(
    async (
      searchText: string,
      targetPage: number,
      append: boolean,
      requestId: number
    ) => {
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }

      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          pageSize: "10",
          activeOnly: "true",
        });
        if (searchText.trim()) {
          params.set("q", searchText.trim());
        }

        const res = await fetch(`/api/clients?${params.toString()}`);
        const data = (await res.json().catch(() => null)) as ClientListResponse | null;

        if (requestId !== searchRequestId.current) return;

        if (!res.ok || !data) {
          notify.error("No se pudo consultar el directorio de clientes.");
          return;
        }

        setResults((prev) => (append ? [...prev, ...data.items] : data.items));
        setPage(data.pagination.page);
        setHasNextPage(data.pagination.hasNextPage);
        setTotal(data.pagination.total);
      } catch {
        if (requestId === searchRequestId.current) {
          notify.error("Error de conexión al buscar clientes.");
        }
      } finally {
        if (requestId === searchRequestId.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    []
  );

  // Buscar bajo demanda, igual que el catálogo de productos.
  React.useEffect(() => {
    const requestId = ++searchRequestId.current;
    const searchText = query.trim();

    if (searchText.length < 2) {
      return;
    }

    const timer = window.setTimeout(() => {
      void fetchClients(searchText, 1, false, requestId);
    }, 250);

    return () => window.clearTimeout(timer);
  }, [query, fetchClients]);

  function handleQueryChange(value: string) {
    searchRequestId.current += 1;
    setQuery(value);
    setResults([]);
    setPage(1);
    setHasNextPage(false);
    setTotal(0);
    setLoading(value.trim().length >= 2);
  }

  const normalizedQuery = query.trim();

  function handleClientCreated(created: ClientListItem) {
    setCreateOpen(false);
    onSelectClient(created);
    setResults((prev) => [
      created,
      ...prev.filter((item) => item.id !== created.id),
    ]);
  }

  // Vista compacta cuando ya hay un cliente seleccionado
  if (selectedClient) {
    return (
      <section
        className={`${
          title.startsWith("1.") ? "" : "border-t border-[var(--ps-border)] pt-5"
        } sm:border-t-0 sm:ps-layer-1 sm:rounded-[var(--ps-radius-lg)] sm:p-5`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)] text-[var(--ps-green-800)]">
              <UserCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-[var(--ps-text-secondary)]">
                  Cliente seleccionado
                </span>
                <Badge variant="success">Listo</Badge>
              </div>
              <h2 className="mt-1 text-base font-semibold text-[var(--ps-text)]">
                {selectedClient.name}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--ps-text-secondary)]">
                <span className="font-medium tabular-nums">
                  RIF · {selectedClient.rif}
                </span>
                {selectedClient.phone ? (
                  <span className="flex items-center gap-1 tabular-nums">
                    <Phone className="h-3.5 w-3.5 text-[var(--ps-teal-700)]" />
                    {formatPhoneDisplay(selectedClient.phone)}
                  </span>
                ) : null}
                {selectedClient.address ? (
                  <span className="flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-[var(--ps-teal-700)]" />
                    <span className="line-clamp-1">{selectedClient.address}</span>
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => onSelectClient(null)}
            className="gap-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Cambiar cliente
          </Button>
        </div>

        {!allowQuickClient &&
        clientDebtInfo &&
        clientDebtInfo.clientId === selectedClient.id &&
        (clientDebtInfo.totalPendingRef > 0 || clientDebtInfo.overdueCount > 0) ? (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2.5 rounded-[var(--ps-radius-md)] border border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)] px-3 py-2.5 text-xs text-[var(--ps-warn-text)]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              <span className="font-semibold">Cliente con saldo pendiente:</span>{" "}
              adeuda{" "}
              <span className="font-semibold tabular-nums">
                ${formatNumberVe(clientDebtInfo.totalPendingRef)} ref.
              </span>
              {clientDebtInfo.overdueCount > 0
                ? ` (${clientDebtInfo.overdueCount} ${
                    clientDebtInfo.overdueCount === 1
                      ? "nota vencida"
                      : "notas vencidas"
                  })`
                : ""}
              . Tenlo en cuenta antes de otorgar nuevo crédito.
            </p>
          </div>
        ) : null}
      </section>
    );
  }

  return (
    <section
      className={`space-y-4 ${
        title.startsWith("1.") ? "" : "border-t border-[var(--ps-border)] pt-5"
      } sm:border-t-0 sm:ps-layer-1 sm:rounded-[var(--ps-radius-lg)] sm:p-5`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-base font-bold tracking-tight text-[var(--ps-text)] sm:font-semibold">
          {title}
        </h2>

        {allowQuickClient ? (
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
            <Button
              type="button"
              size="sm"
              variant={mode === "directory" ? "primary" : "outline"}
              aria-pressed={mode === "directory"}
              onClick={() => {
                setMode("directory");
                if (quickClientName && onQuickClientNameChange) {
                  onQuickClientNameChange("");
                }
              }}
              className="gap-1.5"
            >
              <Search className="h-4 w-4" />
              Directorio
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mode === "new" ? "primary" : "outline"}
              aria-pressed={mode === "new"}
              onClick={() => setMode("new")}
              className="gap-1.5"
            >
              <UserPlus className="h-4 w-4" />
              Cliente nuevo
            </Button>
          </div>
        ) : canCreateClient ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setCreateOpen(true)}
            className="gap-1.5"
          >
            <UserPlus className="h-4 w-4" />
            Registrar cliente nuevo
          </Button>
        ) : null}
      </div>

      {allowQuickClient && mode === "new" ? (
        <Input
          label="Nombre o referencia del cliente"
          placeholder="Ej. Consulta WhatsApp - Ana"
          surface="inset"
          maxLength={150}
          value={quickClientName}
          onChange={(e) => onQuickClientNameChange?.(e.target.value)}
          rightSlot={
            quickClientName ? (
              <button
                type="button"
                aria-label="Limpiar cliente nuevo"
                onClick={() => onQuickClientNameChange?.("")}
                className="rounded-full p-1 text-[var(--ps-text-secondary)] hover:text-[var(--ps-text)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          <Input
            aria-label="Buscar cliente por nombre, RIF o teléfono"
            placeholder="Buscar por nombre, RIF o teléfono…"
            surface="inset"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
            rightSlot={
              query ? (
                <button
                  type="button"
                  aria-label="Limpiar búsqueda de cliente"
                  onClick={() => handleQueryChange("")}
                  className="rounded-full p-1 text-[var(--ps-text-secondary)] hover:text-[var(--ps-text)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : undefined
            }
          />

          {normalizedQuery.length < 2 ? (
            <p className="rounded-[var(--ps-radius-md)] bg-[var(--ps-surface-subtle)] px-3 py-2 text-xs text-[var(--ps-text-secondary)]">
              Escribe al menos 2 caracteres para buscar en el directorio.
            </p>
          ) : loading ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" aria-busy="true">
          {Array.from({ length: 4 }, (_, idx) => (
            <div
              key={idx}
              className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-3 space-y-2"
            >
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </div>
          ) : results.length === 0 ? (
        <EmptyState
          title="No encontramos ese cliente"
          description={
            `No hay coincidencias para "${normalizedQuery}". Puedes registrarlo ahora mismo.`
          }
          action={
            canCreateClient ? (
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() => setCreateOpen(true)}
                className="gap-1.5"
              >
                <UserPlus className="h-4 w-4" />
                Crear cliente nuevo
              </Button>
            ) : undefined
          }
        />
          ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {results.map((client) => (
              <button
                key={client.id}
                type="button"
                onClick={() => onSelectClient(client)}
                className="group flex w-full cursor-pointer items-center justify-between gap-3 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] p-3 text-left transition hover:border-[var(--ps-teal-border)] hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ps-teal-700)]"
              >
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-1 text-sm font-semibold text-[var(--ps-text)] group-hover:text-[var(--ps-teal-800)]">
                    {client.name}
                  </p>
                  <p className="mt-0.5 text-xs tabular-nums text-[var(--ps-text-secondary)]">
                    RIF · {client.rif}
                    {client.phone ? ` · ${formatPhoneDisplay(client.phone)}` : ""}
                  </p>
                </div>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--ps-border)] bg-white text-[var(--ps-teal-700)] transition group-hover:border-[var(--ps-teal-border)] group-hover:bg-[var(--ps-teal-soft)]">
                  <Check className="h-3.5 w-3.5" />
                </span>
              </button>
            ))}
          </div>

          {page > 1 || hasNextPage ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs text-[var(--ps-text-secondary)]">
                Página {page} de {Math.max(1, Math.ceil(total / 10))} ({total} clientes)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={page <= 1 || loading}
                  onClick={() =>
                    void fetchClients(
                      query,
                      page - 1,
                      false,
                      searchRequestId.current
                    )
                  }
                >
                  Anterior
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={!hasNextPage || loading}
                  onClick={() =>
                    void fetchClients(
                      query,
                      page + 1,
                      false,
                      searchRequestId.current
                    )
                  }
                >
                  Siguiente
                </Button>
              </div>
            </div>
          ) : null}
        </div>
          )}
        </>
      )}

      {/* Modal de creación rápida al vuelo (S2) */}
      <ClientFormModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={handleClientCreated}
      />
    </section>
  );
}
