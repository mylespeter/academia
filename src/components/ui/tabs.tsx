"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface TabItem<T extends string> {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
  count?: number;
  description?: ReactNode;
  disabled?: boolean;
}

/**
 * Onglets réutilisables.
 * - underline : onglets soulignés (par défaut)
 * - segmented : boutons groupés
 * - pills     : pastilles
 * - vertical  : menu latéral (paramètres)
 */
export function Tabs<T extends string>({
  value,
  onChange,
  items,
  variant = "underline",
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  items: TabItem<T>[];
  variant?: "underline" | "segmented" | "pills" | "vertical";
  className?: string;
}) {
  // Mobile : la rangée d'onglets défile ; l'onglet actif est toujours ramené dans la zone visible
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = wrap.current;
    const el = box?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!el || !box || box.scrollWidth <= box.clientWidth) return;
    const left = el.offsetLeft - box.offsetLeft;
    if (left < box.scrollLeft || left + el.offsetWidth > box.scrollLeft + box.clientWidth)
      box.scrollTo({ left: Math.max(0, left - 16), behavior: "smooth" });
  }, [value]);

  const count = (i: TabItem<T>, active: boolean) =>
    i.count !== undefined && (
      <span className={cn("rounded-full px-1.5 text-[11px] tabular", active ? "bg-accent-soft text-accent" : "bg-hover text-muted")}>{i.count}</span>
    );

  if (variant === "vertical")
    return (
      <nav className={cn("flex flex-row gap-1 overflow-x-auto no-scrollbar lg:flex-col", className)}>
        {items.map((i) => {
          const active = value === i.value;
          return (
            <button
              key={i.value}
              disabled={i.disabled}
              onClick={() => onChange(i.value)}
              className={cn(
                "flex shrink-0 items-start gap-3 rounded-lg px-3 py-2.5 text-left transition disabled:opacity-40",
                active ? "bg-accent-soft text-fg" : "text-muted hover:bg-hover hover:text-fg"
              )}
            >
              {i.icon && <span className={cn("mt-0.5 [&>svg]:h-4 [&>svg]:w-4", active ? "text-accent" : "text-faint")}>{i.icon}</span>}
              <span className="min-w-0">
                <span className={cn("flex items-center gap-2 text-[13.5px]", active && "font-medium")}>
                  {i.label}
                  {count(i, active)}
                </span>
                {i.description && <span className="mt-0.5 hidden text-xs text-muted lg:block">{i.description}</span>}
              </span>
            </button>
          );
        })}
      </nav>
    );

  if (variant === "segmented")
    return (
      <div ref={wrap} role="tablist" className={cn("inline-flex max-w-full overflow-x-auto no-scrollbar rounded-xl border border-line bg-subtle p-1", className)}>
        {items.map((i) => (
          <button
            key={i.value}
            role="tab"
            aria-selected={value === i.value}
            disabled={i.disabled}
            onClick={() => onChange(i.value)}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium transition",
              value === i.value ? "bg-surface text-fg ring-1 ring-line" : "text-muted hover:text-fg"
            )}
          >
            {i.icon}
            {i.label}
            {i.count !== undefined && <span className="text-xs text-faint tabular">{i.count}</span>}
          </button>
        ))}
      </div>
    );

  if (variant === "pills")
    return (
      <div className={cn("flex flex-wrap gap-2", className)}>
        {items.map((i) => (
          <button
            key={i.value}
            disabled={i.disabled}
            onClick={() => onChange(i.value)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm font-medium transition",
              value === i.value ? "border-primary bg-primary text-primary-fg" : "border-line bg-surface text-fg hover:bg-hover"
            )}
          >
            {i.icon}
            {i.label}
            {i.count !== undefined && <span className="opacity-70 tabular">{i.count}</span>}
          </button>
        ))}
      </div>
    );

  return (
    <div ref={wrap} role="tablist" className={cn("flex max-w-full gap-1 overflow-x-auto no-scrollbar border-b border-line", className)}>
      {items.map((i) => {
        const active = value === i.value;
        return (
          <button
            key={i.value}
            role="tab"
            aria-selected={active}
            disabled={i.disabled}
            onClick={() => onChange(i.value)}
            className={cn(
              "-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 py-2.5 text-[13px] font-medium transition disabled:opacity-40 sm:px-3",
              active ? "border-brand-600 text-fg" : "border-transparent text-muted hover:text-fg"
            )}
          >
            {i.icon && <span className="[&>svg]:h-4 [&>svg]:w-4">{i.icon}</span>}
            {i.label}
            {count(i, active)}
          </button>
        );
      })}
    </div>
  );
}

/** Mise en page "menu vertical + contenu" (pages de paramètres). */
export function TabsLayout({ nav, children, className }: { nav: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]", className)}>
      <div className="lg:sticky lg:top-6 lg:self-start">{nav}</div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/**
 * Onglet actif mémorisé dans l'URL (?tab=…) : il survit au rechargement
 * et peut être partagé par lien.
 */
export function useTabState<T extends string>(defaultValue: T, allowed?: readonly T[], param = "tab") {
  const [tab, setTabState] = useState<T>(defaultValue);
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get(param) as T | null;
    if (v && (!allowed || allowed.includes(v))) setTabState(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setTab = useCallback(
    (v: T) => {
      setTabState(v);
      const url = new URL(window.location.href);
      if (v === defaultValue) url.searchParams.delete(param);
      else url.searchParams.set(param, v);
      window.history.replaceState(window.history.state, "", url.toString());
    },
    [defaultValue, param]
  );
  return [tab, setTab] as const;
}
