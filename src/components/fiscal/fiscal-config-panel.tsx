"use client";

import * as React from "react";
import {
  Building2,
  Lock,
  ReceiptText,
  Save,
  Unlock,
} from "lucide-react";
import { Button, Card, Input, Textarea } from "@/src/components/ui";
import type { ConfiguracionFiscalDto } from "@/src/lib/fiscal/types";
import {
  formatCorrelativo,
  formatNumeroControl,
} from "@/src/lib/fiscal/validation";
import { notify } from "@/src/lib/notify";

interface FiscalConfigPanelProps {
  config: ConfiguracionFiscalDto;
  canEdit: boolean;
  onUpdated: (next: ConfiguracionFiscalDto) => void;
}

// Configuración Fiscal enfocada en 3 bloques: Emisor, Régimen Tributario y Correlativos del Talonario
export function FiscalConfigPanel({
  config,
  canEdit,
  onUpdated,
}: FiscalConfigPanelProps) {
  const [form, setForm] = React.useState<ConfiguracionFiscalDto>(config);
  const [saving, setSaving] = React.useState(false);
  const [unlockCorrelatives, setUnlockCorrelatives] = React.useState(false);

  function updateField<K extends keyof ConfiguracionFiscalDto>(
    key: K,
    value: ConfiguracionFiscalDto[K]
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit || saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/fiscal/configuracion", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          proximoNumeroFactura: Number(form.proximoNumeroFactura),
          digitosCorrelativo: Number(form.digitosCorrelativo),
          proximoNumeroNotaCredito: Number(form.proximoNumeroNotaCredito),
          proximoNumeroNotaDebito: Number(form.proximoNumeroNotaDebito),
          proximoNumeroControl: Number(form.proximoNumeroControl),
          digitosControl: Number(form.digitosControl),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        configuracion?: ConfiguracionFiscalDto;
        error?: string;
      } | null;
      if (!res.ok || !data?.configuracion) {
        notify.error(data?.error ?? "No se pudo guardar la configuración fiscal.");
        return;
      }
      onUpdated(data.configuracion);
      setUnlockCorrelatives(false);
      notify.success("Configuración fiscal actualizada.");
    } catch {
      notify.error("Error de conexión al guardar la configuración.");
    } finally {
      setSaving(false);
    }
  }

  const nextFacturaPreview = formatCorrelativo(
    form.proximoNumeroFactura,
    form.digitosCorrelativo,
    form.serieFactura
  );
  const nextControlPreview = formatNumeroControl(
    form.proximoNumeroControl,
    form.digitosControl,
    form.prefijoControl
  );

  return (
    <form onSubmit={handleSave} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Bloque 1: Datos del Emisor */}
        <Card className="space-y-3 p-4">
          <div className="flex items-center gap-2.5 border-b border-[var(--ps-border)] pb-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--ps-radius-sm)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] text-[var(--ps-teal-700)]">
              <Building2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[var(--ps-text)]">
                1. Datos del Emisor
              </h3>
              <p className="text-[11px] text-[var(--ps-text-secondary)]">
                Membrete fiscal que se congela en cada copia digital y en el Libro de Ventas.
              </p>
            </div>
          </div>

          <Input
            label="Razón Social"
            value={form.razonSocial}
            disabled={!canEdit}
            onChange={(e) => updateField("razonSocial", e.target.value)}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="RIF Emisor"
              value={form.rif}
              disabled={!canEdit}
              onChange={(e) => updateField("rif", e.target.value)}
            />
            <Input
              label="Teléfono"
              value={form.telefono}
              disabled={!canEdit}
              onChange={(e) => updateField("telefono", e.target.value)}
            />
          </div>
          <Textarea
            label="Domicilio Fiscal"
            value={form.domicilioFiscal}
            disabled={!canEdit}
            rows={2}
            onChange={(e) => updateField("domicilioFiscal", e.target.value)}
          />
        </Card>

        {/* Bloque 2: Numeración del Talonario (solo N° Factura y N° Control, protegidos por defecto) */}
        <Card className="flex flex-col justify-between space-y-4 p-4">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-[var(--ps-border)] pb-2.5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--ps-radius-sm)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] text-[var(--ps-teal-700)]">
                  <ReceiptText className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-[var(--ps-text)]">
                    2. Numeración del Talonario
                  </h3>
                  <p className="text-[11px] text-[var(--ps-text-secondary)]">
                    Define desde qué número arranca el talonario; luego avanza solo.
                  </p>
                </div>
              </div>
              {canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setUnlockCorrelatives((prev) => !prev)}
                >
                  {unlockCorrelatives ? (
                    <>
                      <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Bloquear</span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Ajustar</span>
                    </>
                  )}
                </Button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/50 px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-[var(--ps-teal-800)]">
                  Próxima Factura
                </p>
                <p className="mt-0.5 text-base font-bold text-[var(--ps-teal-800)] ps-tabular">
                  {nextFacturaPreview}
                </p>
              </div>
              <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/50 px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-[var(--ps-teal-800)]">
                  Próximo N° Control
                </p>
                <p className="mt-0.5 text-base font-bold text-[var(--ps-teal-800)] ps-tabular">
                  {nextControlPreview}
                </p>
              </div>
            </div>

            {unlockCorrelatives && canEdit ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="N° de Factura inicial"
                  type="number"
                  min={1}
                  value={form.proximoNumeroFactura}
                  onChange={(e) =>
                    updateField("proximoNumeroFactura", Number(e.target.value))
                  }
                />
                <Input
                  label="N° de Control inicial"
                  type="number"
                  min={1}
                  value={form.proximoNumeroControl}
                  onChange={(e) =>
                    updateField("proximoNumeroControl", Number(e.target.value))
                  }
                />
              </div>
            ) : (
              <p className="rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-[var(--ps-surface-subtle)] px-3 py-2.5 text-xs text-[var(--ps-text-secondary)]">
                La numeración avanza automáticamente con cada factura emitida.
                Usa <strong>Ajustar</strong> únicamente al estrenar un talonario
                nuevo.
              </p>
            )}
          </div>
        </Card>
      </div>

      {canEdit && (
        <div className="flex justify-end">
          <Button
            type="submit"
            variant="primary"
            size="sm"
            loading={saving}
            loadingText="Guardando…"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>Guardar configuración</span>
          </Button>
        </div>
      )}

      {/* Aviso discreto de alcance administrativo (solo UI interna) */}
      <p className="text-center text-[11px] text-[var(--ps-text-secondary)]">
        Módulo de cálculo y control administrativo; no sustituye medios
        autorizados por el SENIAT. La emisión fiscal original es responsabilidad
        del contribuyente.
      </p>
    </form>
  );
}
