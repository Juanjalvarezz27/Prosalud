"use client";

import * as React from "react";
import { UserPlus } from "lucide-react";
import { Button, Input, Modal } from "@/src/components/ui";
import { formatPhoneDisplay } from "@/src/lib/clients/normalize";
import { validateClientInput } from "@/src/lib/clients/validation";
import type { ClientListItem } from "@/src/lib/clients/queries";
import { notify } from "@/src/lib/notify";

export interface ClientFormModalProps {
  open: boolean;
  onClose: () => void;
  client?: ClientListItem | null;
  onSaved: (client: ClientListItem) => void;
}

interface FormErrors {
  name?: string;
  rif?: string;
  phone?: string;
  address?: string;
}

function ClientFormBody({
  client,
  onClose,
  onSaved,
  submitting,
  setSubmitting,
}: {
  client?: ClientListItem | null;
  onClose: () => void;
  onSaved: (client: ClientListItem) => void;
  submitting: boolean;
  setSubmitting: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const isEditing = Boolean(client);
  const [name, setName] = React.useState(() => client?.name ?? "");
  const [rif, setRif] = React.useState(() => client?.rif ?? "");
  const [phone, setPhone] = React.useState(
    () => (client?.phone ? formatPhoneDisplay(client.phone) : "")
  );
  const [address, setAddress] = React.useState(() => client?.address ?? "");
  const [errors, setErrors] = React.useState<FormErrors>({});

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validation = validateClientInput({ name, rif, phone, address });
    if (!validation.ok) {
      setErrors({ [validation.field]: validation.error });
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const url = client ? `/api/clients/${client.id}` : "/api/clients";
      const method = client ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(client ? { action: "update" } : {}),
          name: validation.data.name,
          rif: validation.data.rif,
          phone: validation.data.phone,
          address: validation.data.address,
        }),
      });

      const data = (await res.json().catch(() => null)) as {
        client?: ClientListItem;
        error?: string;
        field?: keyof FormErrors;
      } | null;

      if (!res.ok || !data?.client) {
        const message =
          data?.error ??
          (isEditing
            ? "No se pudo actualizar el cliente."
            : "No se pudo registrar el cliente.");
        if (data?.field) {
          setErrors({ [data.field]: message });
        }
        notify.error(message);
        return;
      }

      notify.success(isEditing ? "Cliente actualizado" : "Cliente registrado");
      onSaved(data.client);
      onClose();
    } catch {
      notify.error("Error de conexión al guardar el cliente.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form id="client-create-form" onSubmit={handleSubmit} className="space-y-4">
      <Input
        label="Nombre o razón social"
        placeholder="Ej. Laboratorio Clínico Santa María C.A"
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={errors.name}
        maxLength={150}
        required
        autoFocus
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="RIF o documento"
          placeholder="Ej. J-40525163-8 o V-16464639"
          value={rif}
          onChange={(e) => setRif(e.target.value)}
          error={errors.rif}
          maxLength={20}
          required
        />

        <Input
          label="Teléfono WhatsApp (opcional)"
          placeholder="Ej. 0414-1234567"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={errors.phone}
          maxLength={25}
        />
      </div>

      <Input
        label="Dirección (opcional)"
        placeholder="Ej. Av. Bolívar, Edif. Centro, Valera"
        value={address}
        onChange={(e) => setAddress(e.target.value)}
        error={errors.address}
        maxLength={300}
      />

      <div className="flex items-center justify-end gap-2.5 pt-2">
        <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
          Cancelar
        </Button>
        <Button type="submit" variant="primary" disabled={submitting}>
          {submitting
            ? "Guardando…"
            : isEditing
              ? "Guardar cambios"
              : "Guardar cliente"}
        </Button>
      </div>
    </form>
  );
}

// Modal de alta y edición de cliente (4.3 y 4.4)
export function ClientFormModal({
  open,
  onClose,
  client,
  onSaved,
}: ClientFormModalProps) {
  const [submitting, setSubmitting] = React.useState(false);
  const isEditing = Boolean(client);

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title={isEditing ? "Editar cliente" : "Nuevo cliente"}
      description={
        isEditing
          ? "Actualiza los datos del cliente. El RIF sigue siendo único en el directorio."
          : "Registra un cliente con su RIF único y teléfono normalizado para WhatsApp."
      }
      titleIcon={<UserPlus className="h-5 w-5 text-[#2563EB]" />}
      size="md"
    >
      {open ? (
        <ClientFormBody
          key={client?.id ?? "new"}
          client={client}
          onClose={onClose}
          onSaved={onSaved}
          submitting={submitting}
          setSubmitting={setSubmitting}
        />
      ) : null}
    </Modal>
  );
}
