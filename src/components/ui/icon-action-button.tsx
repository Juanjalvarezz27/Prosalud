import * as React from "react";
import { cn } from "@/src/lib/cn";

export interface IconActionButtonProps {
  label: string;
  variant?: "outline" | "danger" | "secondary" | "blue" | "whatsapp";
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
  showTooltip?: boolean;
  tooltipLabel?: string;
  tooltipPosition?: "left" | "top";
}

const VARIANT_CLASSES: Record<
  NonNullable<IconActionButtonProps["variant"]>,
  string
> = {
  outline:
    "border-[var(--ps-border)] bg-white text-[var(--ps-text)] hover:bg-[var(--ps-surface-subtle)]",
  danger:
    "border-[var(--ps-danger-border)] bg-[var(--ps-danger-bg)] text-[var(--ps-danger-text)] hover:bg-[#fbdada]",
  secondary:
    "border-transparent bg-[var(--ps-teal-700)] text-white hover:bg-[var(--ps-teal-800)]",
  blue:
    "border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] text-[var(--ps-teal-700)] hover:bg-[#d5eef1]",
  whatsapp:
    "border-transparent bg-[#16a34a] text-white hover:bg-[#15803d]",
};

// Botón circular solo con ícono y tooltip flotante hacia la izquierda para tablas
export function IconActionButton({
  label,
  variant = "outline",
  onClick,
  disabled = false,
  children,
  className,
  showTooltip = true,
  tooltipLabel,
  tooltipPosition = "left",
}: IconActionButtonProps) {
  return (
    <div className={cn("group relative inline-flex", className)}>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        title={showTooltip ? undefined : label}
        className={cn(
          "ps-pressable inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border shadow-xs transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ps-teal-700)] disabled:cursor-not-allowed disabled:opacity-60",
          VARIANT_CLASSES[variant]
        )}
      >
        {children}
      </button>
      {showTooltip ? (
        <span
          role="tooltip"
          className={cn(
            "pointer-events-none absolute z-50 whitespace-nowrap rounded-full bg-[#111D24] px-2.5 py-1 text-[11px] font-medium text-white opacity-0 shadow-md transition duration-150 group-hover:opacity-100 group-focus-within:opacity-100",
            tooltipPosition === "top"
              ? "bottom-full left-1/2 mb-2 -translate-x-1/2 translate-y-1 group-hover:translate-y-0 group-focus-within:translate-y-0"
              : "right-full top-1/2 mr-2 -translate-y-1/2 translate-x-1 group-hover:translate-x-0 group-focus-within:translate-x-0"
          )}
        >
          {tooltipLabel ?? label}
        </span>
      ) : null}
    </div>
  );
}
