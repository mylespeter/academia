"use client";

import type { CSSProperties, ReactNode } from "react";
import { cn, initials } from "@/lib/utils";

export type Tone = "gray" | "blue" | "navy" | "green" | "red" | "amber" | "purple" | "cyan";

const tones: Record<Tone, string> = {
  gray: "bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-500/15 dark:text-slate-300 dark:ring-slate-500/25",
  blue: "bg-brand-50 text-brand-700 ring-brand-200 dark:bg-brand-500/15 dark:text-brand-300 dark:ring-brand-500/25",
  navy: "bg-navy-50 text-navy-800 ring-navy-200 dark:bg-navy-400/20 dark:text-navy-100 dark:ring-navy-400/30",
  green: "bg-success-50 text-success-700 ring-success-200 dark:bg-success-500/15 dark:text-success-400 dark:ring-success-500/25",
  red: "bg-red-50 text-red-700 ring-red-200 dark:bg-red-500/15 dark:text-red-300 dark:ring-red-500/25",
  amber: "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/25",
  purple: "bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/25",
  cyan: "bg-cyan-50 text-cyan-700 ring-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:ring-cyan-500/25",
};

export function Badge({ tone = "gray", children, className, dot }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", tones[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

/** Spinner standard de l'app (voir ui/loader.tsx). */
export { Spinner, Loader, PageLoader, LoadingValue } from "./loader";

/** Squelette (réservé aux tableaux de données ; ailleurs, utilisez <Loader /> ou <Spinner />). */
export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div className={cn("animate-pulse rounded-md bg-hover", className)} style={style} />;
}

export function EmptyState({ icon, title, description, action, className }: { icon?: ReactNode; title: string; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-14 text-center", className)}>
      {icon && <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-accent-soft text-accent">{icon}</div>}
      <p className="text-sm font-semibold">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

const palette = ["bg-navy-700", "bg-brand-600", "bg-success-600", "bg-cyan-600", "bg-violet-600", "bg-amber-600", "bg-rose-600", "bg-teal-600"];

export function Avatar({ name, src, size = 32, online, className }: { name?: string | null; src?: string | null; size?: number; online?: boolean; className?: string }) {
  const idx = (name || "").split("").reduce((a, c) => a + c.charCodeAt(0), 0) % palette.length;
  return (
    <span className={cn("relative inline-flex shrink-0", className)} style={{ width: size, height: size }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={name || ""} className="h-full w-full rounded-full object-cover ring-2 ring-surface" />
      ) : (
        <span
          className={cn("grid h-full w-full place-items-center rounded-full font-semibold text-white ring-2 ring-surface", palette[idx])}
          style={{ fontSize: Math.max(10, size * 0.38) }}
        >
          {initials(name)}
        </span>
      )}
      {online !== undefined && (
        <span
          className={cn(
            "absolute bottom-0 right-0 rounded-full ring-2 ring-surface",
            online ? "online-dot bg-success-500" : "bg-slate-300 dark:bg-slate-600"
          )}
          style={{ width: Math.max(8, size * 0.28), height: Math.max(8, size * 0.28) }}
        />
      )}
    </span>
  );
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded border border-line bg-subtle px-1 font-sans text-[11px] font-medium text-muted", className)}>
      {children}
    </kbd>
  );
}

export function Progress({ value, className, tone = "blue" }: { value: number; className?: string; tone?: "blue" | "green" | "navy" | "red" | "amber" }) {
  const c = { blue: "bg-brand-500", green: "bg-success-500", navy: "bg-navy-800 dark:bg-brand-400", red: "bg-red-500", amber: "bg-amber-500" }[tone];
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-hover", className)}>
      <div className={cn("h-full rounded-full transition-all", c)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function OnlineBadge({ online, lastSeen }: { online: boolean; lastSeen?: string | null }) {
  return online ? (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-success-600 dark:text-success-400">
      <span className="online-dot h-2 w-2 rounded-full bg-success-500" /> En ligne
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted" title={lastSeen || undefined}>
      <span className="h-2 w-2 rounded-full bg-slate-300 dark:bg-slate-600" /> Hors ligne
    </span>
  );
}
