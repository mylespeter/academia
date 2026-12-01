"use client";

import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Info } from "lucide-react";
import { MiniBars, Sparkline } from "./charts";
import { cn } from "@/lib/utils";
import { Spinner } from "./loader";


export function Card({ children, className, ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("card", className)} {...rest}>
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  icon,
  description,
  action,
  className,
  border = true,
}: {
  title: ReactNode;
  icon?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  border?: boolean;
}) {
  return (
    // Mobile : l'action passe à la ligne au lieu d'élargir la carte
    <div className={cn("flex flex-wrap items-center justify-between gap-x-3 gap-y-3 px-4 py-4 sm:px-5", border && "border-b border-line", className)}>
      <div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
        {icon && <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-subtle text-muted [&>svg]:h-4 [&>svg]:w-4">{icon}</span>}
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-semibold">{title}</h3>
          {description && <p className="truncate text-xs text-muted">{description}</p>}
        </div>
      </div>
      {action && <div className="no-scrollbar max-w-full overflow-x-auto">{action}</div>}
    </div>
  );
}

export function PageHeader({
  title,
  count,
  description,
  actions,
  children,
}: {
  title: ReactNode;
  count?: number | string;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="mb-5 sm:mb-6">
      <div className="flex flex-wrap items-end justify-between gap-3 sm:gap-4">
        <div className="min-w-0 max-w-full">
          <h1 className="flex flex-wrap items-center gap-2.5 text-xl font-semibold tracking-tight sm:text-2xl">
            {title}
            {count !== undefined && <span className="rounded-md bg-hover px-1.5 py-0.5 text-xs font-medium text-muted tabular">{count}</span>}
          </h1>
          {description && <div className="mt-1 text-sm text-muted">{description}</div>}
        </div>
        {actions && <div className="flex max-w-full flex-wrap items-center gap-2 [&>*]:max-w-full">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export interface KpiItem {
  label: ReactNode;
  value: ReactNode;
  icon?: ReactNode;
  hint?: string;
  /** Variation en % (vert si positive, rouge si négative). */
  delta?: number | null;
  /** Petit texte sous la valeur. */
  sub?: ReactNode;
  tone?: "default" | "green" | "blue" | "amber" | "red";
}

const TONE = {
  default: "",
  green: "text-success-600 dark:text-success-400",
  blue: "text-brand-600 dark:text-brand-400",
  amber: "text-amber-600 dark:text-amber-400",
  red: "text-red-600 dark:text-red-400",
};

/** Indicateurs en ligne, sans carte : une rangée séparée par des traits fins. */
/** KPI en ligne. `loading` : un spinner remplace les chiffres tant que les données ne sont pas là. */
export function Kpis({ items, className, loading }: { items: KpiItem[]; className?: string; loading?: boolean }) {
  return (
    <div className={cn("grid grid-cols-2 border-y border-line sm:flex sm:flex-wrap", className)}>
      {items.map((k, i) => (
        <div
          key={i}
          className={cn(
            "min-w-0 flex-1 px-4 py-3.5 sm:min-w-[150px] sm:border-l sm:border-line sm:px-5 sm:py-4 sm:first:border-l-0 sm:first:pl-0",
            i % 2 === 1 && "border-l border-line sm:border-l",
            i >= 2 && "border-t border-line sm:border-t-0"
          )}
        >
          <div className="flex items-center gap-1.5 text-[13px] text-muted">
            {k.icon && <span className="text-faint [&>svg]:h-3.5 [&>svg]:w-3.5">{k.icon}</span>}
            {k.label}
            {k.hint && (
              <span title={k.hint} className="text-faint">
                <Info className="h-3 w-3" />
              </span>
            )}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className={cn("flex h-8 items-center truncate text-xl font-semibold sm:text-2xl tracking-tight tabular", TONE[k.tone ?? "default"])}>
              {loading ? <Spinner size="md" /> : k.value}
            </span>
            {!loading && k.delta !== undefined && k.delta !== null && (
              <span className={cn("inline-flex items-center text-xs font-medium", k.delta >= 0 ? "text-success-600 dark:text-success-400" : "text-red-600 dark:text-red-400")}>
                {k.delta >= 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                {Math.abs(k.delta).toFixed(1)}%
              </span>
            )}
          </div>
          {k.sub && !loading && <div className="mt-0.5 text-xs text-muted">{k.sub}</div>}
        </div>
      ))}
    </div>
  );
}

export interface TrendKpi {
  label: ReactNode;
  value: ReactNode;
  unit?: string;
  delta?: number | null;
  /** Texte sous la valeur, ex. « vs 7 jours précédents ». */
  sub?: ReactNode;
  chart?: { type: "bars" | "line"; values: number[]; color?: string };
  action?: ReactNode;
}

function DeltaPill({ delta }: { delta: number }) {
  const up = delta >= 0;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs font-medium",
        up ? "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400" : "bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-300"
      )}
    >
      {up ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
      {Math.abs(delta).toFixed(1)}%
    </span>
  );
}

/**
 * KPI avec tendance : grille de cellules séparées par des traits fins,
 * valeur + variation + mini graphique (barres ou courbe). Sans ombre.
 */
/** KPI avec tendance. `loading` : spinner à la place des chiffres et des mini-graphiques. */
export function KpiGrid({ items, className, loading }: { items: TrendKpi[]; className?: string; loading?: boolean }) {
  return (
    <div
      className={cn(
        "grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2",
        items.length === 3 && "xl:grid-cols-3",
        items.length >= 4 && "xl:grid-cols-4",
        className
      )}
    >
      {items.map((k, i) => (
        <div key={i} className="flex min-w-0 items-center gap-4 bg-surface p-4 sm:p-5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2 text-[13px] text-muted">
              <span className="truncate">{k.label}</span>
              {k.action}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {loading ? (
                <span className="flex h-9 items-center">
                  <Spinner size="lg" />
                </span>
              ) : (
                <>
                  <span className="text-2xl font-semibold tracking-tight tabular sm:text-3xl">{k.value}</span>
                  {k.unit && <span className="text-sm text-muted">{k.unit}</span>}
                  {k.delta !== undefined && k.delta !== null && <DeltaPill delta={k.delta} />}
                </>
              )}
            </div>
            {k.sub && !loading && <div className="mt-1 text-xs text-muted">{k.sub}</div>}
          </div>
          {k.chart && !loading &&
            (k.chart.type === "bars" ? (
              <MiniBars values={k.chart.values} color={k.chart.color} className="shrink-0" />
            ) : (
              <Sparkline values={k.chart.values} color={k.chart.color || "#3b82f6"} className="h-12 w-28 shrink-0" />
            ))}
        </div>
      ))}
    </div>
  );
}

/**
 * Fine barre de couleur en haut d'une carte : 80 % de la largeur, centrée,
 * arrondie en bas (elle ne touche pas les bords de la carte).
 */
export function AccentBar({ color, className }: { color?: string; className?: string }) {
  return (
    <div
      aria-hidden
      className={cn("mx-auto h-1 w-4/5 rounded-b-full", !color && "bg-gradient-to-r from-navy-900 via-brand-600 to-success-500", className)}
      style={color ? { background: color } : undefined}
    />
  );
}
