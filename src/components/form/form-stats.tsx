"use client";

import { useMemo } from "react";
import { CalendarDays, FileText, Hash, ListChecks, MessageSquareText, Paperclip, Users } from "lucide-react";
import { Card } from "@/components/ui/layout";
import { AreaChart, BarChart, Donut } from "@/components/ui/charts";
import type { FormField } from "@/components/form/field-input";
import { cn, fmtDateTime, fmtScore } from "@/lib/utils";

export type StatsMode = "numbers" | "charts" | "both";
type Resp = { id: string; answers: Record<string, unknown>; submitted_at: string; full_name: string | null; promotion: string | null };

/** Palette sobre (bleus marine → clairs), comme une fiche de pondération. */
const PALETTE = ["#0b1a4a", "#2563eb", "#7c9ee8", "#b6c7f2", "#0ea5e9", "#1e3a8a", "#60a5fa", "#93c5fd", "#334155", "#94a3b8"];
const colorAt = (i: number) => PALETTE[i % PALETTE.length];

const STOP = new Set(
  "le la les un une des du de d l et ou en au aux a à est sont pour par sur dans avec pas plus ce cet cette ces que qui quoi dont il elle ils elles on nous vous je tu me te se y ne mais car donc ni très tres bien être etre avoir fait faire comme tout tous leur leurs mon ma mes ton ta tes son sa ses notre nos votre vos".split(" ")
);

const isEmpty = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length);

function numStats(nums: number[]) {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const n = s.length;
  const mean = s.reduce((a, b) => a + b, 0) / n;
  const median = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  const sd = Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  return { n, mean, median, min: s[0], max: s[n - 1], sd };
}

/* ───────────────────────── Blocs communs ───────────────────────── */

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-subtle/60 px-4 py-3">
      <div className="truncate text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">{label}</div>
      <div className="mt-1 truncate text-2xl font-bold tabular">{value}</div>
      {sub && <div className="truncate text-xs text-muted">{sub}</div>}
    </div>
  );
}

/** Tableau chiffré : libellé · nombre · % (avec mini barre). */
function CountTable({ rows, total, unit = "réponse(s)" }: { rows: { label: string; count: number; color?: string }[]; total: number; unit?: string }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line">
      <table className="w-full text-sm">
        <thead className="bg-subtle text-left text-xs text-muted">
          <tr>
            <th className="px-3 py-2 font-medium">Choix</th>
            <th className="w-20 px-3 py-2 text-right font-medium">Nombre</th>
            <th className="w-28 px-3 py-2 text-right font-medium">Part</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r, i) => {
            const p = total ? (r.count / total) * 100 : 0;
            return (
              <tr key={r.label + i}>
                <td className="px-3 py-2">
                  <div className="flex min-w-0 items-center gap-2">
                    {r.color && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: r.color }} />}
                    <span className="break-words">{r.label}</span>
                  </div>
                </td>
                <td className="px-3 py-2 text-right font-semibold tabular">{r.count}</td>
                <td className="px-3 py-2 text-right tabular">
                  <div className="flex items-center justify-end gap-2">
                    <span className="hidden h-1.5 w-12 overflow-hidden rounded-full bg-hover sm:block">
                      <span className="block h-full rounded-full bg-brand-600" style={{ width: `${p}%` }} />
                    </span>
                    {fmtScore(p, 1)} %
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="bg-subtle/60 text-xs text-muted">
          <tr>
            <td className="px-3 py-2">Total</td>
            <td className="px-3 py-2 text-right font-semibold tabular">{total}</td>
            <td className="px-3 py-2 text-right">{unit}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Barres horizontales (libellés longs lisibles). */
function HBars({ rows, total }: { rows: { label: string; count: number; color?: string }[]; total: number }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="space-y-2.5">
      {rows.map((r, i) => (
        <div key={r.label + i}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{r.label}</span>
            <span className="shrink-0 tabular text-muted">
              <b className="text-fg">{r.count}</b> · {total ? fmtScore((r.count / total) * 100, 0) : 0} %
            </span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-hover">
            <div className="h-full rounded-full transition-all" style={{ width: `${(r.count / max) * 100}%`, background: r.color ?? colorAt(1) }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Anneau + légende chiffrée (style « pondération »). */
function DonutLegend({ rows, total }: { rows: { label: string; count: number; color: string }[]; total: number }) {
  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="mx-auto shrink-0 sm:mx-0">
        <Donut
          size={150}
          legend={false}
          data={rows.filter((r) => r.count).map((r) => ({ label: r.label, value: r.count, color: r.color }))}
          center={
            <div>
              <div className="text-2xl font-bold tabular">{total}</div>
              <div className="text-[10px] uppercase tracking-wider text-muted">réponses</div>
            </div>
          }
        />
      </div>
      <div className="grid min-w-0 flex-1 basis-56 gap-x-5 gap-y-2 sm:grid-cols-2">
        {rows.map((r) => (
          <div key={r.label} className="flex min-w-0 items-baseline gap-2">
            <span className="h-3 w-3 shrink-0 translate-y-0.5 rounded-full" style={{ background: r.color }} />
            <b className="shrink-0 text-lg tabular">{total ? fmtScore((r.count / total) * 100, 0) : 0} %</b>
            <span className="truncate text-sm text-muted" title={r.label}>
              {r.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

const TYPE_ICON: Record<string, React.ReactNode> = {
  single: <ListChecks className="h-4 w-4" />,
  dropdown: <ListChecks className="h-4 w-4" />,
  multiple: <ListChecks className="h-4 w-4" />,
  number: <Hash className="h-4 w-4" />,
  scale: <Hash className="h-4 w-4" />,
  date: <CalendarDays className="h-4 w-4" />,
  file: <Paperclip className="h-4 w-4" />,
};

/* ───────────────────────── Statistiques d'une question ───────────────────────── */

function FieldStats({ field: f, responses, mode, index, anonymous }: { field: FormField; responses: Resp[]; mode: StatsMode; index: number; anonymous: boolean }) {
  const vals = responses.map((r) => r.answers[f.id]).filter((v) => !isEmpty(v));
  const answered = vals.length;
  const skipped = responses.length - answered;
  const showNumbers = mode !== "charts";
  const showCharts = mode !== "numbers";

  let body: React.ReactNode = null;

  if (["single", "multiple", "dropdown"].includes(f.type)) {
    const rows = f.options.map((o, i) => ({
      label: o.label,
      count: vals.filter((v) => (Array.isArray(v) ? v.includes(o.id) : v === o.id)).length,
      color: colorAt(i),
    }));
    const base = f.type === "multiple" ? answered : answered;
    const top = [...rows].sort((a, b) => b.count - a.count)[0];
    body = (
      <>
        {showNumbers && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label="Réponses" value={answered} sub={skipped ? `${skipped} sans réponse` : "tout le monde a répondu"} />
            <Stat label="Choix le plus fréquent" value={top?.count ? `${fmtScore((top.count / Math.max(1, base)) * 100, 0)} %` : "—"} sub={top?.count ? top.label : undefined} />
            {f.type === "multiple" && (
              <Stat label="Choix par personne" value={answered ? fmtScore(vals.reduce<number>((t, v) => t + (Array.isArray(v) ? v.length : 0), 0) / answered, 1) : "—"} sub="en moyenne" />
            )}
          </div>
        )}
        {showNumbers && <CountTable rows={rows} total={base} unit={f.type === "multiple" ? "personnes (plusieurs choix possibles)" : "réponse(s)"} />}
        {showCharts && (f.type === "multiple" || rows.length > 6 ? <HBars rows={rows} total={base} /> : <DonutLegend rows={rows} total={base} />)}
      </>
    );
  } else if (f.type === "number" || f.type === "scale") {
    const nums = vals.map(Number).filter((x) => !Number.isNaN(x));
    const st = numStats(nums);
    const counts = new Map<number, number>();
    nums.forEach((x) => counts.set(x, (counts.get(x) || 0) + 1));
    const keys = [...counts.keys()].sort((a, b) => a - b);
    // Beaucoup de valeurs différentes : regroupement en 8 tranches
    let dist = keys.map((k) => ({ label: String(k), value: counts.get(k)! }));
    if (keys.length > 12 && st) {
      const step = (st.max - st.min) / 8 || 1;
      dist = Array.from({ length: 8 }, (_, i) => {
        const a = st.min + i * step;
        const b = i === 7 ? st.max + 1e-9 : a + step;
        return { label: `${fmtScore(a, 0)}–${fmtScore(b, 0)}`, value: nums.filter((x) => x >= a && x < b).length };
      });
    }
    body = (
      <>
        {showNumbers && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Réponses" value={answered} />
            <Stat label="Moyenne" value={st ? fmtScore(st.mean) : "—"} />
            <Stat label="Médiane" value={st ? fmtScore(st.median) : "—"} />
            <Stat label="Minimum" value={st ? fmtScore(st.min) : "—"} />
            <Stat label="Maximum" value={st ? fmtScore(st.max) : "—"} />
            <Stat label="Écart-type" value={st ? fmtScore(st.sd) : "—"} />
          </div>
        )}
        {showNumbers && !showCharts && dist.length > 0 && <CountTable rows={dist.map((d) => ({ label: d.label, count: d.value }))} total={answered} />}
        {showCharts && (dist.length ? <BarChart data={dist} height={200} tone="navy" /> : <p className="text-sm text-muted">Aucune réponse.</p>)}
      </>
    );
  } else if (f.type === "date") {
    const dates = vals.map((v) => String(v)).filter(Boolean).sort();
    const byMonth = new Map<string, number>();
    dates.forEach((d) => byMonth.set(d.slice(0, 7), (byMonth.get(d.slice(0, 7)) || 0) + 1));
    const months = [...byMonth.keys()].sort();
    const fmtMonth = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("fr-FR", { month: "short", year: "2-digit" });
    const freq = new Map<string, number>();
    dates.forEach((d) => freq.set(d, (freq.get(d) || 0) + 1));
    const top = [...freq.entries()].sort((a, b) => b[1] - a[1])[0];
    const fmtD = (d?: string) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" }) : "—");
    body = (
      <>
        {showNumbers && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Réponses" value={answered} />
            <Stat label="Plus ancienne" value={<span className="text-lg">{fmtD(dates[0])}</span>} />
            <Stat label="Plus récente" value={<span className="text-lg">{fmtD(dates[dates.length - 1])}</span>} />
            <Stat label="Date la plus citée" value={<span className="text-lg">{fmtD(top?.[0])}</span>} sub={top ? `${top[1]} fois` : undefined} />
          </div>
        )}
        {showNumbers && !showCharts && months.length > 0 && <CountTable rows={months.map((m) => ({ label: fmtMonth(m), count: byMonth.get(m)! }))} total={answered} />}
        {showCharts && (months.length ? <BarChart data={months.map((m) => ({ label: fmtMonth(m), value: byMonth.get(m)! }))} height={180} tone="blue" /> : <p className="text-sm text-muted">Aucune réponse.</p>)}
      </>
    );
  } else if (f.type === "file") {
    const ext = new Map<string, number>();
    vals.forEach((v) => {
      const n = (v as { name?: string }).name || "";
      const e = n.includes(".") ? n.split(".").pop()!.toUpperCase() : "AUTRE";
      ext.set(e, (ext.get(e) || 0) + 1);
    });
    const rows = [...ext.entries()].sort((a, b) => b[1] - a[1]).map(([label, count], i) => ({ label, count, color: colorAt(i) }));
    body = (
      <>
        {showNumbers && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label="Fichiers reçus" value={answered} />
            <Stat label="Sans fichier" value={skipped} />
            <Stat label="Format principal" value={rows[0]?.label ?? "—"} sub={rows[0] ? `${rows[0].count} fichier(s)` : undefined} />
          </div>
        )}
        {showNumbers && !showCharts && rows.length > 0 && <CountTable rows={rows} total={answered} unit="fichier(s)" />}
        {showCharts && (rows.length ? <DonutLegend rows={rows} total={answered} /> : <p className="text-sm text-muted">Aucun fichier.</p>)}
      </>
    );
  } else {
    // Texte libre : longueur, mots les plus fréquents, dernières réponses
    const texts = vals.map((v) => String(v));
    const words = new Map<string, number>();
    texts.forEach((t) =>
      t
        .toLowerCase()
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 2 && !STOP.has(w))
        .forEach((w) => words.set(w, (words.get(w) || 0) + 1))
    );
    const topWords = [...words.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
    const avgLen = texts.length ? texts.reduce((t, x) => t + x.trim().split(/\s+/).length, 0) / texts.length : 0;
    const distinct = new Set(texts.map((t) => t.trim().toLowerCase())).size;
    body = (
      <>
        {showNumbers && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label="Réponses" value={answered} sub={skipped ? `${skipped} sans réponse` : undefined} />
            <Stat label="Longueur moyenne" value={fmtScore(avgLen, 0)} sub="mots par réponse" />
            <Stat label="Réponses différentes" value={distinct} />
          </div>
        )}
        {showCharts && topWords.length > 0 && (
          <div>
            <div className="mb-2 text-xs font-medium text-muted">Mots les plus fréquents</div>
            <HBars rows={topWords.map(([label, count], i) => ({ label, count, color: colorAt(i % 3) }))} total={answered} />
          </div>
        )}
        {showNumbers && (
          <ul className="scrollbar-thin max-h-60 space-y-1.5 overflow-y-auto">
            {responses
              .filter((r) => !isEmpty(r.answers[f.id]))
              .slice(0, 100)
              .map((r) => (
                <li key={r.id} className="rounded-lg bg-subtle px-3 py-2 text-sm">
                  <span className="whitespace-pre-wrap break-words">{String(r.answers[f.id])}</span>
                  {!anonymous && r.full_name && <span className="ml-2 text-xs text-faint">— {r.full_name}</span>}
                </li>
              ))}
            {!answered && <li className="text-sm text-muted">Aucune réponse</li>}
          </ul>
        )}
      </>
    );
  }

  return (
    <Card>
      <div className="flex items-start gap-3 border-b border-line px-5 py-4">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-subtle text-muted">{TYPE_ICON[f.type] ?? <MessageSquareText className="h-4 w-4" />}</span>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">Question {index + 1}</div>
          <h3 className="break-words font-semibold leading-snug">{f.label || "(sans titre)"}</h3>
        </div>
        <span className="shrink-0 rounded-full bg-subtle px-2.5 py-1 text-xs text-muted tabular">
          {answered}/{responses.length}
        </span>
      </div>
      <div className={cn("space-y-4 p-5")}>{body}</div>
    </Card>
  );
}

/* ───────────────────────── Vue d'ensemble ───────────────────────── */

export function FormStats({
  fields,
  responses,
  mode,
  anonymous,
}: {
  fields: FormField[];
  responses: Resp[];
  mode: StatsMode;
  anonymous: boolean;
}) {
  const n = responses.length;
  const overview = useMemo(() => {
    const days = new Map<string, number>();
    responses.forEach((r) => {
      const d = r.submitted_at.slice(0, 10);
      days.set(d, (days.get(d) || 0) + 1);
    });
    // 14 derniers jours (ou depuis la première réponse si plus récente)
    const end = new Date();
    const labels: string[] = [];
    const values: number[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(end.getTime() - i * 864e5).toISOString().slice(0, 10);
      labels.push(new Date(`${d}T00:00:00`).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" }));
      values.push(days.get(d) || 0);
    }
    const complete = fields.length
      ? responses.filter((r) => fields.every((f) => !isEmpty(r.answers[f.id]))).length
      : 0;
    const fillRate = fields.length && n ? (responses.reduce((t, r) => t + fields.filter((f) => !isEmpty(r.answers[f.id])).length, 0) / (n * fields.length)) * 100 : 0;
    const promo = new Map<string, number>();
    responses.forEach((r) => promo.set(r.promotion || "—", (promo.get(r.promotion || "—") || 0) + 1));
    const promos = [...promo.entries()].sort((a, b) => b[1] - a[1]).map(([label, count], i) => ({ label, count, color: colorAt(i) }));
    const busiest = [...days.entries()].sort((a, b) => b[1] - a[1])[0];
    return { labels, values, complete, fillRate, promos, busiest, last7: values.slice(-7).reduce((a, b) => a + b, 0) };
  }, [responses, fields, n]);

  const showNumbers = mode !== "charts";
  const showCharts = mode !== "numbers";

  return (
    <div className="space-y-4">
      {/* Vue d'ensemble */}
      <Card>
        <div className="flex items-center gap-3 border-b border-line px-5 py-4">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-subtle text-muted">
            <FileText className="h-4 w-4" />
          </span>
          <h3 className="font-semibold">Vue d&apos;ensemble</h3>
        </div>
        <div className="space-y-5 p-5">
          {showNumbers && (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Réponses" value={n} sub={`${overview.last7} ces 7 derniers jours`} />
              <Stat label="Copies complètes" value={n ? `${fmtScore((overview.complete / n) * 100, 0)} %` : "—"} sub={`${overview.complete} sur ${n}`} />
              <Stat label="Taux de remplissage" value={n ? `${fmtScore(overview.fillRate, 0)} %` : "—"} sub="questions répondues" />
              <Stat
                label="Dernière réponse"
                value={<span className="text-lg">{n ? fmtDateTime(responses[0].submitted_at) : "—"}</span>}
                sub={overview.busiest ? `pic : ${overview.busiest[1]} le ${new Date(`${overview.busiest[0]}T00:00:00`).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" })}` : undefined}
              />
            </div>
          )}
          {showCharts && (
            <div className={cn("grid gap-6", !anonymous && overview.promos.length > 1 && "lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]")}>
              <div className="min-w-0">
                <div className="mb-2 text-xs font-medium text-muted">Réponses par jour (14 derniers jours)</div>
                <AreaChart labels={overview.labels} series={[{ name: "Réponses", values: overview.values, color: "#2563eb" }]} height={190} />
              </div>
              {!anonymous && overview.promos.length > 1 && (
                <div className="min-w-0">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted">
                    <Users className="h-3.5 w-3.5" /> Par promotion
                  </div>
                  <HBars rows={overview.promos.slice(0, 8)} total={n} />
                </div>
              )}
            </div>
          )}
          {showNumbers && !showCharts && !anonymous && overview.promos.length > 1 && <CountTable rows={overview.promos} total={n} />}
        </div>
      </Card>

      {fields.map((f, i) => (
        <FieldStats key={f.id} field={f} responses={responses} mode={mode} index={i} anonymous={anonymous} />
      ))}
    </div>
  );
}
