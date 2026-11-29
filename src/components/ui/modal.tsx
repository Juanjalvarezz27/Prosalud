"use client";

import * as React from "react";
import { AlertTriangle, X } from "lucide-react";
import { cn } from "@/src/lib/cn";
import { matchesConfirmationPhrase } from "@/src/lib/confirmation";
import { Button } from "./button";
import { Input } from "./input";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  titleIcon?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl" | "2xl" | "wide";
}

const MODAL_SIZES = {
  sm: "max-w-md",
  md: "max-w-lg",
  lg: "max-w-2xl",
  xl: "max-w-4xl",
  "2xl": "max-w-5xl",
  wide: "max-w-[1280px]",
};

// Modal flotante centrado (Capa 3) con cierre por Escape y clic externo
export function Modal({
  open,
  onClose,
  title,
  description,
  titleIcon,
  children,
  footer,
  size = "md",
}: ModalProps) {
  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f1d24]/45 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className={cn(
          "ps-layer-modal ps-route-enter max-h-[90dvh] w-full overflow-hidden rounded-[var(--ps-radius-xl)] bg-white/95 backdrop-blur-xl",
          MODAL_SIZES[size]
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ps-scrollbar-subtle max-h-[90dvh] overflow-y-auto overscroll-contain p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              {titleIcon ? (
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--ps-radius-md)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/70 text-[var(--ps-teal-700)] shadow-xs">
                  {titleIcon}
                </span>
              ) : null}
              <div className="min-w-0">
                <h2
                  className={cn(
                    "font-bold text-[var(--ps-text)]",
                    titleIcon ? "text-lg leading-tight sm:text-xl" : "text-base sm:text-lg"
                  )}
                >
                  {title}
                </h2>
                {description && (
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ps-text-secondary)] sm:text-sm">
                    {description}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ventana"
              className="ps-pressable flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/80 text-[var(--ps-text-secondary)] hover:bg-white hover:text-[var(--ps-text)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-4">{children}</div>

          {footer && (
            <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--ps-border)] pt-4">
              {footer}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

// Hoja inferior estilo iOS en móvil y panel centrado en escritorio (Capa 3)
export function BottomSheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
}: BottomSheetProps) {
  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0f1d24]/45 sm:items-center sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="ps-layer-modal max-h-[88vh] w-full overflow-hidden rounded-t-[var(--ps-radius-xl)] bg-white/95 backdrop-blur-xl sm:max-w-lg sm:rounded-[var(--ps-radius-xl)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ps-scrollbar-subtle max-h-[88vh] overflow-y-auto px-5 pb-6 pt-3 sm:p-6">
          <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-[var(--ps-muted-border)] sm:hidden" />
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-[var(--ps-text)] sm:text-lg">{title}</h2>
              {description && (
                <p className="mt-1 text-xs leading-relaxed text-[var(--ps-text-secondary)] sm:text-sm">
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar panel"
              className="ps-pressable flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/80 text-[var(--ps-text-secondary)] hover:bg-white hover:text-[var(--ps-text)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-4">{children}</div>

          {footer && (
            <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--ps-border)] pt-4">
              {footer}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "primary";
  loading?: boolean;
  confirmationPhrase?: string;
}

// Diálogo de confirmación obligatoria previo a acciones críticas o destructivas
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  variant = "danger",
  loading = false,
  confirmationPhrase,
}: ConfirmDialogProps) {
  const [typedPhrase, setTypedPhrase] = React.useState("");
  const requiresPhrase = Boolean(confirmationPhrase);
  const phraseMatches =
    !confirmationPhrase ||
    matchesConfirmationPhrase(typedPhrase, confirmationPhrase);

  const handleClose = () => {
    if (loading) return;
    setTypedPhrase("");
    onClose();
  };

  const handleConfirm = () => {
    if (loading || !phraseMatches) return;
    setTypedPhrase("");
    onConfirm();
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={handleClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={variant}
            onClick={handleConfirm}
            loading={loading}
            loadingText="Aplicando…"
            disabled={requiresPhrase && !phraseMatches}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <div
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl",
            variant === "danger"
              ? "bg-[var(--ps-danger-bg)] text-[var(--ps-danger-text)]"
              : "bg-[var(--ps-green-soft)] text-[var(--ps-green-800)]"
          )}
        >
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="text-sm leading-relaxed text-[var(--ps-text-secondary)]">{description}</p>
      </div>
      {confirmationPhrase ? (
        <div className="mt-4">
          <Input
            label={`Escribe ${confirmationPhrase} para confirmar`}
            value={typedPhrase}
            onChange={(event) => setTypedPhrase(event.target.value)}
            placeholder={confirmationPhrase}
            autoComplete="off"
            autoCapitalize="characters"
            autoFocus={open}
            spellCheck={false}
          />
        </div>
      ) : null}
    </Modal>
  );
}
