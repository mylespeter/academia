"use client";

import { forwardRef, useEffect, useRef, useState, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "success" | "accent";
type Size = "xs" | "sm" | "md" | "lg" | "icon" | "icon-sm";

const variants: Record<Variant, string> = {
  primary: "bg-primary text-primary-fg hover:bg-primary-hover ",
  accent: "bg-brand-600 text-white hover:bg-brand-700 ",
  secondary: "bg-subtle text-fg hover:bg-hover border border-line",
  outline: "border border-line bg-surface text-fg hover:bg-hover ",
  ghost: "text-muted hover:text-fg hover:bg-hover",
  danger: "bg-red-600 text-white hover:bg-red-700 ",
  success: "bg-success-600 text-white hover:bg-success-700 ",
};

const sizes: Record<Size, string> = {
  xs: "h-7 px-2 text-xs gap-1 rounded-md",
  sm: "h-8 px-3 text-[13px] gap-1.5 rounded-lg",
  md: "h-9 px-3.5 text-sm gap-2 rounded-lg",
  lg: "h-11 px-5 text-[15px] gap-2 rounded-xl",
  icon: "h-9 w-9 rounded-lg",
  "icon-sm": "h-7 w-7 rounded-md",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
}

/**
 * Gère le chargement d'une action asynchrone : si `fn` renvoie une promesse,
 * `busy` reste vrai jusqu'à sa fin et les clics suivants sont ignorés.
 */
export function useAsyncAction<A extends unknown[]>(fn?: (...args: A) => unknown) {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const run = (...args: A) => {
    if (!fn || running.current) return;
    const r = fn(...args);
    if (r && typeof (r as Promise<unknown>).then === "function") {
      running.current = true;
      setBusy(true);
      (r as Promise<unknown>)
        .catch(() => {
          /* l'erreur est gérée par l'appelant (toast…) */
        })
        .finally(() => {
          running.current = false;
          if (alive.current) setBusy(false);
        });
    }
  };
  return { busy, run };
}

/**
 * Bouton. Le spinner s'affiche :
 *  - avec `loading` ;
 *  - automatiquement si `onClick` renvoie une promesse (async), jusqu'à sa fin.
 * Le bouton est désactivé pendant le chargement (pas de double envoi).
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "outline", size = "md", loading, icon, className, children, disabled, type = "button", onClick, ...rest },
  ref
) {
  const { busy, run } = useAsyncAction((e: MouseEvent<HTMLButtonElement>) => onClick?.(e) as unknown);
  const isLoading = loading || busy;
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      onClick={onClick ? run : undefined}
      className={cn(
        "focus-ring inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-medium transition-colors disabled:pointer-events-none disabled:opacity-50",
        isLoading && "disabled:opacity-70",
        variants[variant],
        sizes[size],
        className
      )}
      {...rest}
    >
      {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {(size === "icon" || size === "icon-sm") && isLoading ? null : children}
    </button>
  );
});

/**
 * Bouton « texte » ou icône seule, sans style de bouton (liens d'action, petites icônes).
 * Même comportement que Button : spinner automatique si l'action est asynchrone.
 */
export function TextButton({
  onClick,
  icon,
  children,
  className,
  disabled,
  title,
}: {
  onClick: () => unknown;
  icon?: ReactNode;
  children?: ReactNode;
  className?: string;
  disabled?: boolean;
  title?: string;
}) {
  const { busy, run } = useAsyncAction(onClick);
  return (
    <button type="button" title={title} disabled={disabled || busy} aria-busy={busy || undefined} onClick={() => run()} className={cn("disabled:cursor-wait disabled:opacity-60", className)}>
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : icon}
      {children}
    </button>
  );
}
