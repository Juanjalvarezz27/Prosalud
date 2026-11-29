"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { Button, Input, Modal } from "@/src/components/ui";
import { notify } from "@/src/lib/notify";

export interface ManualRateModalProps {
  open: boolean;
  onClose: () => void;
  defaultEffectiveDate: string;
}

// Modal de fijación manual de tasa BCV para administrador con confirmación > 35% (2.5, R18)
export function ManualRateModal({
  open,
  onClose,
  defaultEffectiveDate,
}: ManualRateModalProps) {
  const router = useRouter();
  const [value, setValue] = React.useState("");
  const [effectiveDate, setEffectiveDate] = React.useState(defaultEffectiveDate);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [confirmationWarning, setConfirmationWarning] = React.useState<string | null>(
    null
  );

  async function submitRate(confirmLargeVariation: boolean) {
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/bcv/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          value,
          effectiveDate,
          confirmLargeVariation,
        }),
      });

      const data = (await res.json().catch(() => null)) as {
        error?: string;
        requiresConfirmation?: boolean;
      } | null;

      if (res.status === 409 && data?.requiresConfirmation) {
        setConfirmationWarning(
          data.error ??
            "La variación supera el 35% respecto a la tasa anterior. Confirma para aplicarla."
        );
        return;
      }

      if (!res.ok) {
        const message = data?.error ?? "No se pudo guardar la tasa manual.";
        setError(message);
        notify.error(message);
        return;
      }

      notify.success("Tasa BCV manual registrada");
      onClose();
      router.refresh();
    } catch {
      const message = "Error de conexión al guardar la tasa BCV.";
      setError(message);
      notify.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitRate(Boolean(confirmationWarning));
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Fijar tasa BCV manual"
      description="Registra una tasa con su fecha valor. Quedará auditada con tu usuario (R14)."
      size="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Tasa BCV (Bs/$)"
          placeholder="Ej. 45,1234"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setConfirmationWarning(null);
            setError(null);
          }}
          hint="Máximo 8 decimales. Acepta coma o punto decimal."
          error={error ?? undefined}
          required
          autoFocus
        />

        <Input
          label="Fecha valor"
          type="date"
          value={effectiveDate}
          onChange={(e) => setEffectiveDate(e.target.value)}
          hint="Fecha de vigencia en hora de Caracas (R17)."
          required
        />

        {confirmationWarning && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[var(--ps-radius-md)] border border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)] p-3 text-xs text-[var(--ps-warn-text)]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{confirmationWarning}</p>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={submitting}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            variant={confirmationWarning ? "danger" : "primary"}
            disabled={submitting}
          >
            {submitting
              ? "Guardando…"
              : confirmationWarning
                ? "Confirmar y guardar"
                : "Guardar tasa"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
