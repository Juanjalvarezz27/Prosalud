"use client";

import * as React from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/src/lib/cn";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
  options: SelectOption[];
  placeholder?: string;
}

// Selector híbrido: nativo en móvil y menú flotante estilo Apple en escritorio
export function Select({
  label,
  hint,
  error,
  options,
  placeholder,
  id,
  disabled,
  className,
  value,
  defaultValue,
  onChange,
  ...props
}: SelectProps) {
  const generatedId = React.useId();
  const fieldId = id ?? generatedId;
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [open, setOpen] = React.useState(false);
  const [uncontrolledValue, setUncontrolledValue] = React.useState(
    defaultValue !== undefined ? String(defaultValue) : ""
  );

  const isControlled = value !== undefined;
  const currentValue = isControlled ? String(value) : uncontrolledValue;
  const selectedOption = options.find((opt) => opt.value === currentValue);
  const displayLabel = selectedOption?.label ?? placeholder ?? options[0]?.label ?? "";

  React.useEffect(() => {
    if (!open) return;
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function handleDesktopSelect(nextValue: string) {
    if (!isControlled) {
      setUncontrolledValue(nextValue);
    }
    setOpen(false);
    if (onChange) {
      const syntheticEvent = {
        target: { value: nextValue },
        currentTarget: { value: nextValue },
      } as React.ChangeEvent<HTMLSelectElement>;
      onChange(syntheticEvent);
    }
  }

  const triggerClasses = cn(
    "min-h-11 w-full appearance-none rounded-[var(--ps-radius-md)] px-3.5 pr-10 text-left text-sm transition focus:outline-none",
    disabled
      ? "cursor-not-allowed bg-[var(--ps-muted-bg)] text-[var(--ps-muted-text)] border border-[var(--ps-muted-border)] opacity-75"
      : error
        ? "border border-[var(--ps-danger-text)] bg-[var(--ps-danger-bg)]/40 text-[var(--ps-text)] focus:bg-white focus:ring-3 focus:ring-[var(--ps-danger-border)]"
        : "ps-inset cursor-pointer text-[var(--ps-text)] focus:bg-white focus:ring-3 focus:ring-[var(--ps-teal-soft)] focus:outline-1 focus:outline-[var(--ps-teal-700)]",
    className
  );

  return (
    <div ref={containerRef} className="space-y-1.5">
      {label && (
        <label htmlFor={fieldId} className="block text-xs font-medium text-[var(--ps-text)]">
          {label}
        </label>
      )}

      {/* Vista móvil: selector nativo del teléfono */}
      <div className="relative md:hidden">
        <select
          id={fieldId}
          disabled={disabled}
          value={value}
          defaultValue={value === undefined ? defaultValue : undefined}
          onChange={onChange}
          aria-invalid={Boolean(error) || undefined}
          className={triggerClasses}
          {...props}
        >
          {placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {options.map((opt) => (
            <option key={opt.value} value={opt.value} disabled={opt.disabled}>
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ps-text-secondary)]"
        />
      </div>

      {/* Vista escritorio: menú flotante estilizado (Capa 3) */}
      <div className="relative hidden md:block">
        <button
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-invalid={Boolean(error) || undefined}
          onClick={() => !disabled && setOpen((prev) => !prev)}
          className={cn(
            triggerClasses,
            "flex items-center justify-between",
            open && !disabled && "bg-white ring-3 ring-[var(--ps-teal-soft)] outline-1 outline-[var(--ps-teal-700)]"
          )}
        >
          <span
            className={cn(
              "truncate",
              !selectedOption && placeholder && "text-[var(--ps-text-muted)]"
            )}
          >
            {displayLabel}
          </span>
        </button>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ps-text-secondary)] transition-transform duration-150",
            open && "rotate-180"
          )}
        />

        {open && !disabled && (
          <ul
            role="listbox"
            className="ps-layer-3 absolute left-0 right-0 z-30 mt-1.5 max-h-60 overflow-y-auto rounded-[var(--ps-radius-lg)] bg-white/95 p-1.5 backdrop-blur-xl"
          >
            {options.map((opt) => {
              const isSelected = opt.value === currentValue;
              return (
                <li key={opt.value} role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    disabled={opt.disabled}
                    onClick={() => handleDesktopSelect(opt.value)}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-[var(--ps-radius-sm)] px-3 py-2 text-left text-sm transition",
                      opt.disabled
                        ? "cursor-not-allowed text-[var(--ps-text-muted)] opacity-60"
                        : isSelected
                          ? "bg-[var(--ps-teal-soft)] font-semibold text-[var(--ps-teal-800)]"
                          : "cursor-pointer text-[var(--ps-text)] hover:bg-[var(--ps-surface-subtle)]"
                    )}
                  >
                    <span className="truncate">{opt.label}</span>
                    {isSelected && (
                      <Check className="h-4 w-4 shrink-0 text-[var(--ps-teal-700)]" aria-hidden="true" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {error ? (
        <p className="text-xs font-medium text-[var(--ps-danger-text)]">{error}</p>
      ) : (
        hint && <p className="text-xs text-[var(--ps-text-secondary)]">{hint}</p>
      )}
    </div>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedControlProps<T extends string> {
  label?: string;
  value: T;
  onChange: (value: T) => void;
  options: Array<SegmentedOption<T>>;
  disabled?: boolean;
  className?: string;
}

// Control segmentado estilo Apple sobre riel hundido
export function SegmentedControl<T extends string>({
  label,
  value,
  onChange,
  options,
  disabled = false,
  className,
}: SegmentedControlProps<T>) {
  return (
    <div className={cn("space-y-1.5", className)}>
      {label && <span className="block text-xs font-medium text-[var(--ps-text)]">{label}</span>}
      <div
        role="radiogroup"
        aria-label={label}
        className={cn(
          "ps-inset grid rounded-[var(--ps-radius-md)] p-1",
          disabled && "opacity-65"
        )}
        style={{ gridTemplateColumns: `repeat(${Math.max(1, options.length)}, minmax(0, 1fr))` }}
      >
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => onChange(opt.value)}
              className={cn(
                "min-h-9 rounded-[var(--ps-radius-sm)] px-3 py-1.5 text-center text-xs transition sm:text-sm",
                disabled ? "cursor-not-allowed" : "cursor-pointer",
                active
                  ? "ps-layer-1 font-semibold text-[var(--ps-teal-800)]"
                  : "font-medium text-[var(--ps-text-secondary)] hover:text-[var(--ps-text)]"
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
