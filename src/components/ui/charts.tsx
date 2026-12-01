"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/* ─── Jauge à graduations (inspirée "Customer Satisfaction Score") ─── */
export function Gauge({ value, max = 100, label, sub }: { value: number; max?: number; label?: string; sub?: string }) {
  const ticks = 40;
  const ratio = Math.max(0, Math.min(1, value / max));
  const active = Math.round(ratio * ticks);
  return (
    <div className="relative mx-auto w-full max-w-[300px]">
      <svg viewBox="0 0 200 116" className="w-full">
        {Array.from({ length: ticks + 1 }).map((_, i) => {
          const a = Math.PI - (i / ticks) * Math.PI;
          const r1 = 78;
          const r2 = i % 5 === 0 ? 94 : 90;
          const x1 = 100 + r1 * Math.cos(a);
          const y1 = 104 - r1 * Math.sin(a);
          const x2 = 100 + r2 * Math.cos(a);
          const y2 = 104 - r2 * Math.sin(a);
          const on = i <= active;
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              strokeWidth={4}
              strokeLinecap="round"
              className={on ? "stroke-brand-500" : "stroke-brand-200 dark:stroke-brand-500/25"}
              style={{ opacity: on ? 0.55 + 0.45 * (i / ticks) : 1 }}
            />
          );
        })}
      </svg>
      <div className="absolute inset-x-0 bottom-1 flex flex-col items-center">
        <div className="flex items-baseline gap-1">
          <span className="text-4xl font-semibold tracking-tight tabular">{Math.round(value)}</span>
          <span className="text-sm text-muted">/ {max}</span>
        </div>
        {label && <span className="text-xs text-muted">{label}</span>}
      </div>
      {sub && (
        <div className="mt-1 flex justify-between px-3 text-xs text-faint">
          <span>0</span>
          <span>{max}</span>
        </div>
      )}
    </div>
  );
}

/* ─── Échelle commune : graduations « rondes » (1, 2, 5 × 10ⁿ) ─── */
function niceScale(maxValue: number, steps = 4) {
  const raw = Math.max(Number.isFinite(maxValue) ? maxValue : 1, 1) / steps;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  const step = Math.max(m <= 1 ? p : m <= 2 ? 2 * p : m <= 5 ? 5 * p : 10 * p, 1);
  const top = step * steps;
  return { top, ticks: Array.from({ length: steps + 1 }, (_, i) => i * step) };
}

const PLOT = { left: 40, right: 12, top: 10, bottom: 26 };

/** Grille + libellés Y + libellés X, parfaitement alignés sur la zone de tracé. */
function ChartFrame({
  height,
  top,
  ticks,
  labels,
  format,
  children,
  overlay,
  onMove,
  onLeave,
  centered,
}: {
  height: number;
  top: number;
  ticks: number[];
  labels: string[];
  format: (v: number) => string;
  children: React.ReactNode;
  overlay?: React.ReactNode;
  onMove?: (ratio: number) => void;
  onLeave?: () => void;
  /** Libellés X au centre de chaque tranche (barres) plutôt que sur les points (courbes). */
  centered?: boolean;
}) {
  const n = labels.length;
  // Nombre de libellés X selon la largeur réelle (≈ 1 libellé / 70 px) : pas de chevauchement sur mobile
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const maxLabels = Math.max(2, Math.floor((w - PLOT.left - PLOT.right) / 70));
  const every = Math.max(1, Math.ceil(n / maxLabels));
  const move = (clientX: number, el: HTMLElement) => {
    if (!onMove) return;
    const r = el.getBoundingClientRect();
    onMove(Math.min(1, Math.max(0, (clientX - r.left) / r.width)));
  };
  return (
    <div ref={ref} className="relative select-none" style={{ height }}>
      {/* Graduations Y */}
      {ticks.map((t) => {
        const y = `calc(${PLOT.top}px + (100% - ${PLOT.top + PLOT.bottom}px) * ${1 - t / top})`;
        return (
          <div key={t} className="pointer-events-none absolute flex items-center" style={{ top: y, left: 0, right: PLOT.right, transform: "translateY(-50%)" }}>
            <span className="w-8 pr-2 text-right text-[11px] text-faint tabular">{format(t)}</span>
            <div className={cn("h-px flex-1", t === 0 ? "bg-line-strong" : "border-t border-dashed border-line")} />
          </div>
        );
      })}
      {/* Zone de tracé */}
      <div
        className="absolute"
        style={{ left: PLOT.left, right: PLOT.right, top: PLOT.top, bottom: PLOT.bottom }}
        onPointerMove={(e) => move(e.clientX, e.currentTarget)}
        onPointerDown={(e) => move(e.clientX, e.currentTarget)}
        onPointerLeave={onLeave}
      >
        {children}
        {overlay}
      </div>
      {/* Libellés X */}
      <div className="pointer-events-none absolute" style={{ left: PLOT.left, right: PLOT.right, bottom: 0, height: 18 }}>
        {labels.map((l, i) => {
          if (i % every !== 0 && i !== n - 1) return null;
          if (i !== n - 1 && n - 1 - i < every && i % every === 0 && i !== 0) return null;
          const x = centered ? (i + 0.5) / n : n <= 1 ? 0.5 : i / (n - 1);
          const align = centered ? "-50%" : i === 0 ? "0%" : i === n - 1 ? "-100%" : "-50%";
          return (
            <span key={i} className="absolute whitespace-nowrap text-[11px] text-faint" style={{ left: `${x * 100}%`, transform: `translateX(${align})` }}>
              {l}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** Infobulle qui ne déborde jamais : elle bascule à gauche près du bord droit. */
function Tip({ ratio, title, rows }: { ratio: number; title: string; rows: { color: string; name: string; value: string }[] }) {
  const right = ratio > 0.6;
  return (
    <div
      className="pointer-events-none absolute top-2 z-10 whitespace-nowrap rounded-lg border border-line bg-surface px-3 py-2 text-xs"
      style={{ left: `${ratio * 100}%`, transform: right ? "translateX(calc(-100% - 12px))" : "translateX(12px)" }}
    >
      <div className="mb-1 text-muted">{title}</div>
      {rows.map((r) => (
        <div key={r.name} className="flex items-center gap-2 py-0.5">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: r.color }} />
          <span className="text-muted">{r.name}</span>
          <b className="ml-auto pl-3 tabular">{r.value}</b>
        </div>
      ))}
    </div>
  );
}

/* ─── Histogramme ─── */
export function BarChart({
  data,
  height = 200,
  tone = "green",
  format = (v: number) => String(v),
}: {
  data: { label: string; value: number; hint?: string }[];
  height?: number;
  tone?: "green" | "blue" | "navy";
  format?: (v: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const { top, ticks } = niceScale(Math.max(0, ...data.map((d) => d.value)));
  const color = { green: "#10b981", blue: "#3b82f6", navy: "#2b54a0" }[tone];
  const n = Math.max(1, data.length);
  return (
    <ChartFrame
      height={height}
      top={top}
      ticks={ticks}
      labels={data.map((d) => d.label)}
      format={format}
      centered
      onMove={(r) => setHover(Math.min(n - 1, Math.floor(r * n)))}
      onLeave={() => setHover(null)}
      overlay={
        hover !== null &&
        data[hover] && (
          <Tip ratio={(hover + 0.5) / n} title={data[hover].label} rows={[{ color, name: data[hover].hint ?? "Valeur", value: format(data[hover].value) }]} />
        )
      }
    >
      <div className="absolute inset-0 flex items-end">
        {data.map((d, i) => (
          <div key={i} className="relative flex h-full flex-1 items-end justify-center">
            {hover === i && <div className="absolute inset-x-[12%] inset-y-0 rounded-md bg-hover" />}
            <div
              className="relative w-[56%] max-w-10 rounded-t-md transition-opacity"
              style={{ height: `${(d.value / top) * 100}%`, minHeight: d.value ? 3 : 0, background: color, opacity: hover === null || hover === i ? 1 : 0.45 }}
            />
          </div>
        ))}
      </div>
    </ChartFrame>
  );
}

/* ─── Courbe / aire, 1 à N séries ─── */
export function AreaChart({
  labels,
  series,
  height = 200,
  format = (v: number) => String(v),
}: {
  labels: string[];
  series: { name: string; values: number[]; color: string }[];
  height?: number;
  format?: (v: number) => string;
}) {
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  const n = labels.length;
  const { top, ticks } = niceScale(Math.max(0, ...series.flatMap((s) => s.values)));
  const xr = (i: number) => (n <= 1 ? 0.5 : i / (n - 1));
  const y = (v: number) => 100 - (v / top) * 100;
  return (
    <div>
      <ChartFrame
        height={height}
        top={top}
        ticks={ticks}
        labels={labels}
        format={format}
        onMove={(r) => setHover(Math.round(r * (n - 1)))}
        onLeave={() => setHover(null)}
        overlay={
          hover !== null &&
          labels[hover] !== undefined && (
            <>
              <div className="pointer-events-none absolute inset-y-0 w-px border-l border-dashed border-line-strong" style={{ left: `${xr(hover) * 100}%` }} />
              {series.map((s) => (
                <span
                  key={s.name}
                  className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface"
                  style={{ left: `${xr(hover) * 100}%`, top: `${y(s.values[hover] ?? 0)}%`, background: s.color }}
                />
              ))}
              <Tip ratio={xr(hover)} title={labels[hover]} rows={series.map((s) => ({ color: s.color, name: s.name, value: format(s.values[hover] ?? 0) }))} />
            </>
          )
        }
      >
        <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
          <defs>
            {series.map((s, k) => (
              <linearGradient key={k} id={`a${id}${k}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={0.22} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          {series.map((s, k) => {
            const pts = s.values.map((v, i) => `${xr(i) * 100},${y(v)}`).join(" ");
            return (
              <g key={k}>
                <polygon points={`0,100 ${pts} 100,100`} fill={`url(#a${id}${k})`} />
                <polyline points={pts} fill="none" stroke={s.color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
              </g>
            );
          })}
        </svg>
      </ChartFrame>
      <div className="mt-3 flex flex-wrap justify-center gap-5 text-xs text-muted">
        {series.map((s) => (
          <span key={s.name} className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
            {s.name}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ─── Anneau (inspiré "Projects Overview") ─── */
export function Donut({ data, size = 170, center, legend = true }: { data: { label: string; value: number; color: string }[]; size?: number; center?: React.ReactNode; legend?: boolean }) {
  const total = data.reduce((a, d) => a + d.value, 0) || 1;
  const r = 40;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle cx="50" cy="50" r={r} fill="none" strokeWidth="12" className="stroke-hover" />
          {data.map((d, i) => {
            const len = (d.value / total) * c;
            const el = (
              <circle
                key={i}
                cx="50"
                cy="50"
                r={r}
                fill="none"
                stroke={d.color}
                strokeWidth="12"
                strokeDasharray={`${Math.max(0, len - 1)} ${c}`}
                strokeDashoffset={-acc}
              />
            );
            acc += len;
            return el;
          })}
        </svg>
        {center && <div className="absolute inset-0 grid place-items-center text-center">{center}</div>}
      </div>
      {legend && <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
        {data.map((d) => (
          <span key={d.label} className="inline-flex items-center gap-1.5 text-muted">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: d.color }} />
            {d.label} : <b className="text-fg tabular">{d.value}</b>
          </span>
        ))}
      </div>}
    </div>
  );
}

export function Sparkline({ values, color = "#10b981", className }: { values: number[]; color?: string; className?: string }) {
  const id = useId();
  if (!values.length) return null;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 100},${100 - ((v - min) / (max - min || 1)) * 90 - 5}`).join(" ");
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={cn("h-12 w-28", className)}>
      <defs>
        <linearGradient id={`s${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity={0.25} />
          <stop offset="1" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <polygon points={`0,100 ${pts} 100,100`} fill={`url(#s${id})`} />
      <polyline points={pts} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}


/* ─── Mini histogramme (KPI) : dernière barre mise en avant ─── */
export function MiniBars({ values, className, color = "#3b82f6" }: { values: number[]; className?: string; color?: string }) {
  const max = Math.max(1, ...values);
  return (
    <div className={cn("flex h-12 items-end gap-1", className)}>
      {values.map((v, i) => {
        const last = i === values.length - 1;
        return (
          <span
            key={i}
            title={String(v)}
            className={cn("w-2.5 rounded-[3px]", !last && "bg-hover")}
            style={{ height: `${Math.max(8, (v / max) * 100)}%`, background: last ? color : undefined }}
          />
        );
      })}
    </div>
  );
}
