"use client";

import * as React from "react";
import { MessageCircle } from "lucide-react";
import { Button, Input, Modal } from "@/src/components/ui";
import { normalizeWhatsappPhone } from "@/src/lib/clients/normalize";

export interface WhatsAppPhoneModalProps {
  open: boolean;
  clientName: string;
  initialPhone?: string | null;
  onClose: () => void;
  onConfirm: (normalizedPhone: string) => void | Promise<void>;
}

function WhatsAppPhoneForm({
  initialPhone,
  setSubmitting,
  onClose,
  onConfirm,
}: {
  initialPhone?: string | null;
  setSubmitting: React.Dispatch<React.SetStateAction<boolean>>;
  onClose: () => void;
  onConfirm: (normalizedPhone: string) => void | Promise<void>;
}) {
  const [rawPhone, setRawPhone] = React.useState(() => initialPhone ?? "");
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = rawPhone.trim();
    if (!trimmed) {
      setError("Ingresa un teléfono WhatsApp válido (ej. 0414-1234567).");
      return;
    }

    const result = normalizeWhatsappPhone(trimmed);
    if (!result.valid || !result.phone) {
      setError(
        !result.valid
          ? result.error
          : "Ingresa un teléfono WhatsApp válido (ej. 0414-1234567)."
      );
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onConfirm(result.phone);
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form id="whatsapp-phone-form" onSubmit={handleSubmit} className="space-y-3">
      <Input
        label="Número de WhatsApp"
        placeholder="Ej. 0414-1234567 o +58 414 1234567"
        value={rawPhone}
        onChange={(e) => {
          setRawPhone(e.target.value);
          if (error) setError(null);
        }}
        error={error ?? undefined}
        hint="Formato venezolano (04xx / 02xx o +58). No modifica los datos guardados del cliente."
        autoFocus
      />
    </form>
  );
}

// Modal para ingresar o corregir un teléfono venezolano válido antes de abrir WhatsApp (8.6)
export function WhatsAppPhoneModal({
  open,
  clientName,
  initialPhone,
  onClose,
  onConfirm,
}: WhatsAppPhoneModalProps) {
  const [submitting, setSubmitting] = React.useState(false);

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Teléfono WhatsApp del cliente"
      description={`${clientName} no tiene un número WhatsApp válido registrado. Escríbelo para continuar.`}
      titleIcon={<MessageCircle className="h-5 w-5" aria-hidden="true" />}
      size="sm"
      footer={
        <>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={submitting}
            onClick={onClose}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            form="whatsapp-phone-form"
            size="sm"
            variant="whatsapp"
            disabled={submitting}
            className="gap-1.5"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            <span className="sm:hidden">WhatsApp</span>
            <span className="hidden sm:inline">Continuar a WhatsApp</span>
          </Button>
        </>
      }
    >
      {open ? (
        <WhatsAppPhoneForm
          key={`${clientName}::${initialPhone ?? ""}`}
          initialPhone={initialPhone}
          setSubmitting={setSubmitting}
          onClose={onClose}
          onConfirm={onConfirm}
        />
      ) : null}
    </Modal>
  );
}
