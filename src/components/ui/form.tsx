"use client";

import { Select as CustomSelect } from "./select";

import {
  forwardRef,
  useEffect,
  useRef,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { Check, ChevronDown, Loader2, Minus, Search, X } from "lucide-react";
import { useAsyncAction } from "./button";
import { cn } from "@/lib/utils";

const field =
  "w-full rounded-lg border border-line bg-surface px-3 text-sm text-fg placeholder:text-faint  transition focus:border-brand-500 focus:outline-none focus:ring-3 focus:ring-brand-500/15 disabled:opacity-60 aria-[invalid=true]:border-red-500";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { icon?: ReactNode }>(function Input(
  { className, icon, ...p },
  ref
) {
  if (!icon) return <input ref={ref} className={cn(field, "h-9", className)} {...p} />;
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint">{icon}</span>
      <input ref={ref} className={cn(field, "h-9 pl-9", className)} {...p} />
    </div>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...p },
  ref
) {
  return <textarea ref={ref} className={cn(field, "min-h-[84px] py-2 leading-relaxed", className)} {...p} />;
});

/** Liste déroulante personnalisée (voir ./select.tsx). */
export const Select = CustomSelect;

export function Label({ children, className, htmlFor }: { children: ReactNode; className?: string; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className={cn("mb-1.5 block text-[13px] font-medium text-fg", className)}>
      {children}
    </label>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  className,
  required,
}: {
  label?: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  className?: string;
  required?: boolean;
}) {
  return (
    <div className={className}>
      {label && (
        <Label>
          {label}
          {required && <span className="ml-0.5 text-red-500">*</span>}
        </Label>
      )}
      {children}
      {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export function Checkbox({
  checked,
  indeterminate,
  onChange,
  disabled,
  className,
  label,
  onClick,
}: {
  checked: boolean;
  indeterminate?: boolean;
  onChange?: (v: boolean) => void;
  disabled?: boolean;
  className?: string;
  label?: ReactNode;
  onClick?: (e: React.MouseEvent) => void;
}) {
  const box = (
    <button
      type="button"
      role="checkbox"
      aria-checked={indeterminate ? "mixed" : checked}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.(e);
        onChange?.(!checked);
      }}
      className={cn(
        "focus-ring grid h-4 w-4 shrink-0 place-items-center rounded-[5px] border transition",
        checked || indeterminate ? "border-brand-600 bg-brand-600 text-white" : "border-line-strong bg-surface hover:border-brand-400",
        disabled && "opacity-50",
        className
      )}
    >
      {indeterminate ? <Minus className="h-3 w-3" strokeWidth={3} /> : checked ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
    </button>
  );
  if (!label) return box;
  return (
    <div className="inline-flex cursor-pointer select-none items-center gap-2 text-sm" onClick={() => !disabled && onChange?.(!checked)}>
      {box}
      {label}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  disabled,
  label,
  description,
  size = "md",
}: {
  checked: boolean;
  /** Si la fonction renvoie une promesse, l'interrupteur affiche un chargement jusqu'à sa fin. */
  onChange: (v: boolean) => unknown;
  disabled?: boolean;
  label?: ReactNode;
  description?: ReactNode;
  size?: "sm" | "md";
}) {
  const { busy, run } = useAsyncAction(onChange);
  const sw = (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-busy={busy || undefined}
      disabled={disabled || busy}
      onClick={() => run(!checked)}
      className={cn(
        "focus-ring relative inline-flex shrink-0 items-center rounded-full transition-colors disabled:opacity-50",
        size === "sm" ? "h-4 w-7" : "h-5 w-9",
        checked ? "bg-brand-600" : "bg-line-strong"
      )}
    >
      <span
        className={cn(
          "inline-block transform rounded-full bg-white  transition",
          size === "sm" ? "h-3 w-3" : "h-4 w-4",
          checked ? (size === "sm" ? "translate-x-3.5" : "translate-x-[18px]") : "translate-x-0.5"
        )}
      >
        {busy && <Loader2 className="h-full w-full animate-spin p-0.5 text-brand-600" />}
      </span>
    </button>
  );
  if (!label) return sw;
  return (
    <div className="flex items-start justify-between gap-4 py-1">
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        {description && <div className="text-xs text-muted">{description}</div>}
      </div>
      {sw}
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = "Rechercher…",
  className,
  autoFocus,
  inputRef,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
      <input
        ref={inputRef}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={cn(field, "h-9 pl-8 pr-8")}
      />
      {value && (
        <button type="button" onClick={() => onChange("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-faint hover:text-fg">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

/** Champ fichier stylé (glisser-déposer). */
export function FileDrop({
  onFiles,
  accept,
  multiple,
  label = "Glissez un fichier ici ou cliquez pour parcourir",
  hint,
}: {
  onFiles: (f: File[]) => void;
  accept?: string;
  multiple?: boolean;
  label?: string;
  hint?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const zone = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const z = zone.current;
    if (!z) return;
    const over = (e: DragEvent) => {
      e.preventDefault();
      z.dataset.over = "1";
    };
    const leave = () => delete z.dataset.over;
    const drop = (e: DragEvent) => {
      e.preventDefault();
      delete z.dataset.over;
      const files: File[] = e.dataTransfer ? Array.from(e.dataTransfer.files) : [];
      if (files.length) onFiles(multiple ? files : files.slice(0, 1));
    };
    z.addEventListener("dragover", over);
    z.addEventListener("dragleave", leave);
    z.addEventListener("drop", drop);
    return () => {
      z.removeEventListener("dragover", over);
      z.removeEventListener("dragleave", leave);
      z.removeEventListener("drop", drop);
    };
  }, [onFiles, multiple]);
  return (
    <div
      ref={zone}
      onClick={() => ref.current?.click()}
      className="cursor-pointer rounded-xl border-2 border-dashed border-line-strong bg-subtle px-6 py-8 text-center transition hover:border-brand-400 data-[over]:border-brand-500 data-[over]:bg-accent-soft"
    >
      <p className="text-sm font-medium">{label}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
      <input
        ref={ref}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          const f: File[] = e.target.files ? Array.from(e.target.files) : [];
          if (f.length) onFiles(f);
          e.target.value = "";
        }}
      />
    </div>
  );
}
