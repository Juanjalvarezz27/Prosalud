import * as React from "react";
import { cn } from "@/src/lib/cn";

export interface IconActionButtonProps {
  label: string;
  variant?: "outline" | "danger" | "secondary";
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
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
};

// Botón circular solo con ícono y tooltip flotante hacia la izquierda para tablas
export function IconActionButton({
  label,
  variant = "outline",
  onClick,
  children,
  className,
}: IconActionButtonProps) {
  return (
    <div className={cn("group relative inline-flex", className)}>
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        className={cn(
          "ps-pressable inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border shadow-xs transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ps-teal-700)]",
          VARIANT_CLASSES[variant]
        )}
      >
        {children}
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute right-full top-1/2 z-30 mr-2 -translate-y-1/2 translate-x-1 whitespace-nowrap rounded-full bg-[#111D24] px-2.5 py-1 text-[11px] font-medium text-white opacity-0 shadow-md transition duration-150 group-hover:translate-x-0 group-hover:opacity-100 group-focus-within:translate-x-0 group-focus-within:opacity-100"
      >
        {label}
      </span>
    </div>
  );
}
