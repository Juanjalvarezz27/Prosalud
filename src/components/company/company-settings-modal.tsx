"use client";

import * as React from "react";
import Image from "next/image";
import { Building2, RotateCcw, Upload } from "lucide-react";
import { Button, Input, Modal, Skeleton, SkeletonField, Textarea } from "@/src/components/ui";
import {
  COMPANY_LOGO_MAX_BYTES,
  COMPANY_LOGO_MAX_DATA_URL_LEN,
  DEFAULT_COMPANY_SETTINGS,
  type CompanySettingsData,
} from "@/src/lib/company/validation";
import { notify } from "@/src/lib/notify";

export interface CompanySettingsModalProps {
  open: boolean;
  onClose: () => void;
}

type LoadState =
  | { status: "ready"; company: CompanySettingsData }
  | { status: "error"; message: string };

const ALLOWED_LOGO_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

function CompanySettingsSkeleton() {
  return (
    <div className="space-y-4">
      <div className="ps-inset flex flex-col gap-3 rounded-[var(--ps-radius-md)] p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton rounded="md" className="h-14 w-44" />
        <div className="flex gap-2">
          <Skeleton rounded="full" className="h-9 w-28" />
          <Skeleton rounded="full" className="h-9 w-24" />
        </div>
      </div>
      <div className="grid gap-3.5 sm:grid-cols-2">
        <SkeletonField labelClassName="w-28" />
        <SkeletonField labelClassName="w-20" />
      </div>
      <SkeletonField labelClassName="w-24" />
      <SkeletonField labelClassName="w-32" controlClassName="h-24" />
    </div>
  );
}

interface CompanyFormProps {
  initial: CompanySettingsData;
  saving: boolean;
  onSavingChange: (saving: boolean) => void;
  onSaved: (company: CompanySettingsData) => void;
  onCancel: () => void;
}

function CompanySettingsForm({
  initial,
  saving,
  onSavingChange,
  onSaved,
  onCancel,
}: CompanyFormProps) {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [businessName, setBusinessName] = React.useState(initial.businessName);
  const [rif, setRif] = React.useState(initial.rif);
  const [phones, setPhones] = React.useState(initial.phones ?? "");
  const [address, setAddress] = React.useState(initial.address);
  const [logoDataUrl, setLogoDataUrl] = React.useState<string | null>(initial.logoDataUrl);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  function clearFieldError(field: string) {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function handleLogoSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!ALLOWED_LOGO_TYPES.has(file.type)) {
      const msg = "Formato de imagen no compatible. Usa PNG, JPG o WEBP.";
      setFieldErrors((prev) => ({ ...prev, logoDataUrl: msg }));
      notify.error(msg);
      return;
    }

    if (file.size > COMPANY_LOGO_MAX_BYTES) {
      const msg = "El logo excede el tamaño máximo de 512 KB.";
      setFieldErrors((prev) => ({ ...prev, logoDataUrl: msg }));
      notify.error(msg);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      const rawDataUrl = reader.result;

      if (file.type !== "image/webp") {
        setLogoDataUrl(rawDataUrl);
        clearFieldError("logoDataUrl");
        return;
      }

      // Convierte WEBP a PNG para garantizar compatibilidad directa con el generador de PDF
      const img = new window.Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          setLogoDataUrl(rawDataUrl);
          clearFieldError("logoDataUrl");
          return;
        }
        ctx.drawImage(img, 0, 0);
        const pngDataUrl = canvas.toDataURL("image/png");
        if (pngDataUrl.length > COMPANY_LOGO_MAX_DATA_URL_LEN) {
          const message =
            "El logo convertido a PNG supera el límite permitido (512 KB). Usa una imagen más pequeña o en formato JPG.";
          setFieldErrors((prev) => ({ ...prev, logoDataUrl: message }));
          notify.warning(message);
          return;
        }
        setLogoDataUrl(pngDataUrl);
        clearFieldError("logoDataUrl");
      };
      img.onerror = () => {
        const message = "No se pudo convertir el archivo WEBP. Sube un PNG o JPG.";
        setFieldErrors((prev) => ({ ...prev, logoDataUrl: message }));
        notify.error(message);
      };
      img.src = rawDataUrl;
    };
    reader.onerror = () => {
      notify.error("No se pudo leer el archivo seleccionado.");
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;

    setFieldErrors({});
    onSavingChange(true);
    try {
      const res = await fetch("/api/company", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessName,
          rif,
          phones,
          address,
          logoDataUrl,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { company?: CompanySettingsData; error?: string; field?: string }
        | null;

      if (!res.ok || !data?.company) {
        const message = data?.error ?? "No se pudieron guardar los datos de la empresa.";
        if (data?.field) {
          setFieldErrors({ [data.field]: message });
        }
        notify.error(message);
        return;
      }

      notify.success("Datos de la empresa actualizados.");
      onSaved(data.company);
    } catch {
      notify.error("Error de conexión al guardar la configuración.");
    } finally {
      onSavingChange(false);
    }
  }

  const previewSrc = logoDataUrl ?? "/logo.png";

  return (
    <form id="company-settings-form" onSubmit={handleSubmit} className="space-y-4">
      <div className="ps-inset rounded-[var(--ps-radius-md)] p-3.5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-14 min-w-32 max-w-48 items-center justify-center rounded-[var(--ps-radius-sm)] border border-[var(--ps-border)] bg-white px-3 py-1.5 shadow-xs">
              <Image
                src={previewSrc}
                alt="Logo de la empresa"
                width={200}
                height={56}
                unoptimized
                className="h-10 w-auto max-w-full object-contain"
              />
            </div>
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-[var(--ps-text)]">
                Logotipo para documentos PDF
              </p>
              <p className="text-[11px] text-[var(--ps-text-secondary)]">
                {logoDataUrl
                  ? "Logo personalizado cargado (PNG/JPG/WEBP)."
                  : "Usando logotipo oficial ProSalud predeterminado."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleLogoSelect}
              className="hidden"
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={saving}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Cambiar logo
            </Button>
            {logoDataUrl ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={saving}
                onClick={() => {
                  setLogoDataUrl(null);
                  clearFieldError("logoDataUrl");
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Restaurar oficial
              </Button>
            ) : null}
          </div>
        </div>
        {fieldErrors.logoDataUrl ? (
          <p className="mt-2 text-xs font-medium text-[var(--ps-danger-text)]">
            {fieldErrors.logoDataUrl}
          </p>
        ) : null}
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2">
        <Input
          label="Razón social"
          required
          value={businessName}
          disabled={saving}
          error={fieldErrors.businessName}
          placeholder={DEFAULT_COMPANY_SETTINGS.businessName}
          onChange={(e) => {
            setBusinessName(e.target.value);
            clearFieldError("businessName");
          }}
        />
        <Input
          label="RIF"
          required
          value={rif}
          disabled={saving}
          error={fieldErrors.rif}
          placeholder={DEFAULT_COMPANY_SETTINGS.rif}
          hint="Formato: J-50435652-2"
          onChange={(e) => {
            setRif(e.target.value);
            clearFieldError("rif");
          }}
        />
      </div>

      <Input
        label="Teléfono(s) de contacto"
        value={phones}
        disabled={saving}
        error={fieldErrors.phones}
        placeholder={DEFAULT_COMPANY_SETTINGS.phones}
        hint="Si hay varios, sepáralos con / o coma."
        onChange={(e) => {
          setPhones(e.target.value);
          clearFieldError("phones");
        }}
      />

      <Textarea
        label="Dirección fiscal"
        required
        rows={3}
        value={address}
        disabled={saving}
        error={fieldErrors.address}
        placeholder={DEFAULT_COMPANY_SETTINGS.address}
        onChange={(e) => {
          setAddress(e.target.value);
          clearFieldError("address");
        }}
      />

      <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--ps-border)] pt-4">
        <Button type="button" variant="secondary" disabled={saving} onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Guardando…" : "Guardar cambios"}
        </Button>
      </div>
    </form>
  );
}

// Modal administrativo para editar los datos fiscales y logotipo de la empresa
export function CompanySettingsModal({ open, onClose }: CompanySettingsModalProps) {
  const [loadState, setLoadState] = React.useState<LoadState | null>(null);
  const [reloadTick, setReloadTick] = React.useState(0);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;

    const controller = new AbortController();
    fetch("/api/company", { signal: controller.signal, cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | { company?: CompanySettingsData; error?: string }
          | null;
        if (controller.signal.aborted) return;
        if (!res.ok || !data?.company) {
          setLoadState({
            status: "error",
            message: data?.error ?? "No se pudieron cargar los datos de la empresa.",
          });
          return;
        }
        setLoadState({ status: "ready", company: data.company });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setLoadState({
            status: "error",
            message: "Error de conexión al cargar los datos de la empresa.",
          });
        }
      });

    return () => controller.abort();
  }, [open, reloadTick]);

  function handleRequestClose() {
    if (saving) return;
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={handleRequestClose}
      onExitComplete={() => {
        setLoadState(null);
      }}
      title="Configuración de empresa"
      description="Datos fiscales y logotipo usados en el encabezado de cotizaciones y notas de entrega."
      titleIcon={<Building2 className="h-5 w-5" aria-hidden="true" />}
      size="lg"
    >
      {loadState === null ? (
        <CompanySettingsSkeleton />
      ) : loadState.status === "error" ? (
        <div className="space-y-4">
          <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-danger-border)] bg-[var(--ps-danger-bg)] px-4 py-3 text-sm text-[var(--ps-danger-text)]">
            {loadState.message}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={handleRequestClose}>
              Cerrar
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                setLoadState(null);
                setReloadTick((t) => t + 1);
              }}
            >
              Reintentar
            </Button>
          </div>
        </div>
      ) : (
        <CompanySettingsForm
          key={`${loadState.company.updatedAt}-${reloadTick}`}
          initial={loadState.company}
          saving={saving}
          onSavingChange={setSaving}
          onSaved={() => {
            onClose();
          }}
          onCancel={handleRequestClose}
        />
      )}
    </Modal>
  );
}
