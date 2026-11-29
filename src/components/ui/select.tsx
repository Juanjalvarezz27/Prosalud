"use client";

import * as React from "react";
import { Check, ChevronDown, Search } from "lucide-react";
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
  /** Muestra un campo de búsqueda dentro del menú flotante de escritorio */
  searchable?: boolean;
}

// Normaliza acentos y mayúsculas para buscar opciones con naturalidad
function normalizeText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es");
}

// Selector híbrido: nativo en móvil y menú flotante estilo Apple en escritorio
export function Select({
  label,
  hint,
  error,
  options,
  placeholder,
  searchable = false,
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
  const searchRef = React.useRef<HTMLInputElement>(null);
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [uncontrolledValue, setUncontrolledValue] = React.useState(
    defaultValue !== undefined ? String(defaultValue) : ""
  );

  const isControlled = value !== undefined;
  const currentValue = isControlled ? String(value) : uncontrolledValue;
  const selectedOption = options.find((opt) => opt.value === currentValue);
  const displayLabel = selectedOption?.label ?? placeholder ?? options[0]?.label ?? "";

  const normalizedSearch = normalizeText(search.trim());
  const filteredOptions = normalizedSearch
    ? options.filter((opt) => normalizeText(opt.label).includes(normalizedSearch))
    : options;

  React.useEffect(() => {
    if (open && searchable) {
      searchRef.current?.focus();
    }
  }, [open, searchable]);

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
          onClick={() => {
            if (disabled) return;
            if (!open) setSearch("");
            setOpen((prev) => !prev);
          }}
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
          <div className="ps-layer-3 absolute left-0 right-0 z-30 mt-1.5 rounded-[var(--ps-radius-lg)] bg-white/95 p-1.5 backdrop-blur-xl">
            {searchable && (
              <div className="relative mb-1.5">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ps-text-secondary)]"
                />
                <input
                  ref={searchRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar…"
                  aria-label={`Buscar en ${label ?? "opciones"}`}
                  className="min-h-9 w-full rounded-[var(--ps-radius-sm)] border border-[var(--ps-border)] bg-white pl-9 pr-3 text-sm text-[var(--ps-text)] placeholder:text-[var(--ps-text-secondary)]/75 focus:outline-none focus:ring-2 focus:ring-[var(--ps-teal-soft)]"
                />
              </div>
            )}

            <ul
              role="listbox"
              className={cn(
                "overflow-y-auto",
                searchable ? "max-h-52" : "max-h-60"
              )}
            >
              {filteredOptions.map((opt) => {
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

              {filteredOptions.length === 0 && (
                <li className="px-3 py-2 text-sm text-[var(--ps-text-secondary)]">
                  Sin resultados
                </li>
              )}
            </ul>
          </div>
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
