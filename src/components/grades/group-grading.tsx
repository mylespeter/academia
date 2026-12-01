"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, CornerDownLeft, Plus, Search, Users2, X } from "lucide-react";
import { Card } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { Avatar, Badge, EmptyState, Kbd, Loader } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { RoleBadge, roleOf } from "@/components/groups/role-badge";
import { useQuery } from "@/hooks/use-query";
import type { Assessment } from "@/hooks/use-data";
import { queueGrade } from "@/lib/grade-sync";
import { ScoreTip, blockScoreTyping, useBlockTip } from "@/components/grades/warn-bubble";
import { cn, fmtScore, normalize, pct, scoreTone } from "@/lib/utils";

type Member = { id: string; full_name: string; matricule: string | null; avatar_url: string | null };
type Group = { id: string; name: string; leader_id: string | null; deputy_id: string | null; secretary_id: string | null; members: Member[] };
type GroupingDetail = { grouping: { id: string; title: string }; groups: Group[] };
type GroupingRow = { id: string; title: string; groups: number; students: number; evaluations: number };
export type CellGrade = { score: number | null; is_absent: boolean };

/** "12", "12,5", "15/20" (converti), "abs" → absent, "" → effacer */
export function parseCell(raw: string, max: number): { score: number | null; absent: boolean; clear?: boolean; error?: string } {
  const v = raw.trim().toLowerCase().replace(",", ".");
  if (!v) return { score: null, absent: false, clear: true };
  if (["a", "abs", "absent", "x"].includes(v)) return { score: null, absent: true };
  const frac = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(v);
  let n: number;
  if (frac) {
    const den = Number(frac[2]);
    if (!den) return { score: null, absent: false, error: "Dénominateur invalide" };
    n = Math.round((Number(frac[1]) / den) * max * 100) / 100;
  } else n = Number(v);
  if (Number.isNaN(n)) return { score: null, absent: false, error: "Saisie invalide" };
  if (n > max) return { score: null, absent: false, error: `Maximum : ${max}` };
  if (n < 0) return { score: null, absent: false, error: "Pas de cote négative" };
  return { score: Math.round(n * 100) / 100, absent: false };
}

/**
 * Cotation par groupe. On choisit les groupes (groupement), une de leurs évaluations, puis un groupe.
 * « Cote pour tout le groupe » (activé par défaut) : la cote tapée dans la case d'un membre
 * va à tous les membres pour cette case. Désactivé : membre par membre.
 * Même file hors ligne que la saisie individuelle : rien n'attend le réseau.
 */
export function GroupGrading({
  courseId,
  assessment,
  assessments,
  onAssessment,
  onNewEvaluation,
  gradeMap,
  partMap,
  initialGrouping,
  onGroupingChange,
}: {
  courseId: string;
  assessment: Assessment | null;
  assessments: Assessment[];
  onAssessment: (id: string) => void;
  onNewEvaluation: (groupingId: string, title: string) => void;
  gradeMap: Map<string, CellGrade>;
  partMap: Map<string, Record<string, number | null>>;
  initialGrouping?: string | null;
  onGroupingChange?: (id: string | null) => void;
}) {
  const toast = useToast();
  const { data: groupings } = useQuery<GroupingRow[]>(`/api/groups?course_id=${courseId}`, { live: ["groups"] });
  const [groupingId, setGroupingId] = useState<string | null>(initialGrouping ?? null);
  useEffect(() => {
    if (!groupings) return;
    if (groupingId && groupings.some((g) => g.id === groupingId)) return;
    // Par défaut : le groupement de l'évaluation affichée, sinon le plus récent
    const pick = groupings.find((g) => g.id === assessment?.grouping_id) ?? groupings[0];
    setGroupingId(pick?.id ?? null);
  }, [groupings, groupingId, assessment?.grouping_id]);
  useEffect(() => onGroupingChange?.(groupingId), [groupingId, onGroupingChange]);

  // Évaluations de ce groupement ; on bascule dessus automatiquement
  const evals = useMemo(() => assessments.filter((a) => a.grouping_id && a.grouping_id === groupingId), [assessments, groupingId]);
  useEffect(() => {
    if (evals.length && !evals.some((e) => e.id === assessment?.id)) onAssessment(evals[0].id);
  }, [evals, assessment?.id, onAssessment]);
  const active = assessment && evals.some((e) => e.id === assessment.id) ? assessment : null;

  const crits = active && (active.criteria?.length ?? 0) >= 2 ? active.criteria! : [];
  const columns = active
    ? crits.length
      ? crits.map((c) => ({ id: c.id as string | null, label: c.label, max: Number(c.max_score) }))
      : [{ id: null as string | null, label: "Cote", max: Number(active.max_score) }]
    : [];

  const { data: detail } = useQuery<GroupingDetail>(groupingId ? `/api/groupings/${groupingId}` : null, { live: ["groups"] });
  const groups = useMemo(() => detail?.groups ?? [], [detail]);
  const groupingTitle = groupings?.find((g) => g.id === groupingId)?.title ?? "";

  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const [groupId, setGroupId] = useState<string | null>(null);
  /** Activé par défaut : une cote tapée pour un membre va à tout le groupe. */
  const [whole, setWhole] = useState(true);
  const searchRef = useRef<HTMLInputElement>(null);
  const group = groups.find((g) => g.id === groupId) ?? null;

  const results = useMemo(() => {
    const t = normalize(q).trim();
    if (!t) return groups.slice(0, 30).map((g) => ({ g, hit: null as Member | null }));
    const out: { g: Group; hit: Member | null }[] = [];
    for (const g of groups) {
      if (normalize(g.name).includes(t)) out.push({ g, hit: null });
      else {
        const m = g.members.find((x) => normalize(`${x.full_name} ${x.matricule ?? ""}`).includes(t));
        if (m) out.push({ g, hit: m });
      }
    }
    return out.slice(0, 30);
  }, [q, groups]);
  useEffect(() => setHi(0), [q]);

  const done = (g: Group) => g.members.filter((m) => gradeMap.has(m.id)).length;
  const choose = (g: Group) => {
    setGroupId(g.id);
    setQ("");
    requestAnimationFrame(() => document.getElementById("gg-0-0")?.focus());
  };

  /** Enregistre une case ; avec « tout le groupe », la même cote va à chaque membre (sauf « absent »). */
  const commit = (m: Member, col: { id: string | null; label: string }, p: { score: number | null; absent: boolean; clear?: boolean }) => {
    if (!active || !group) return;
    const label = (x: Member) => `${x.full_name} · ${active.label}${crits.length ? ` · ${col.label}` : ""}`;
    if (p.absent) {
      queueGrade({ assessment_id: active.id, student_id: m.id, score: null, is_absent: true, label: label(m) });
      return;
    }
    const targets = whole ? group.members : [m];
    for (const x of targets) queueGrade({ assessment_id: active.id, criterion_id: col.id, student_id: x.id, score: p.score, is_absent: false, label: label(x) });
    if (whole && targets.length > 1) toast.success(`${group.name} · ${col.label}`, `${p.clear ? "Effacée" : `${fmtScore(p.score)} / ${(columns.find((c) => c.id === col.id) ?? columns[0]).max}`} pour les ${targets.length} membres`);
  };

  const idx = group ? groups.findIndex((g) => g.id === group.id) : -1;

  if (!groupings) return <Loader label="Chargement des groupes…" className="py-16" />;
  if (!groupings.length)
    return (
      <Card>
        <EmptyState
          icon={<Users2 className="h-5 w-5" />}
          title="Aucun groupe dans ce cours"
          description="Créez d'abord les groupes de travail ; vous y ajouterez ensuite leurs évaluations."
          action={
            <Link href={`/dashboard/groups?new=1&course=${courseId}`}>
              <Button variant="primary">Créer des groupes</Button>
            </Link>
          }
        />
      </Card>
    );

  return (
    <Card className="p-4 sm:p-5">
      {/* Groupement + ses évaluations */}
      <div className="space-y-3">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-muted">Groupes</label>
          <Select value={groupingId ?? ""} onChange={(e) => (setGroupingId(e.target.value), setGroupId(null))}>
            {groupings.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title} · {g.groups} groupe(s)
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-muted">Évaluation du groupe</label>
          <div className="flex flex-wrap items-center gap-1.5">
            {evals.map((a) => (
              <button
                key={a.id}
                onClick={() => onAssessment(a.id)}
                className={cn(
                  "inline-flex h-9 max-w-full items-center gap-2 rounded-lg border px-3 text-[13px] font-medium transition",
                  a.id === active?.id ? "border-primary bg-primary text-primary-fg" : "border-line bg-surface hover:bg-hover"
                )}
              >
                <span className="truncate">{a.label}</span>
                <span className={cn("shrink-0 text-xs", a.id === active?.id ? "opacity-70" : "text-muted")}>
                  {(a.criteria?.length ?? 0) >= 2 ? `${a.criteria!.length} cases · ` : ""}/{Number(a.max_score)}
                </span>
              </button>
            ))}
            {groupingId && (
              <Button size="md" variant="outline" icon={<Plus className="h-4 w-4" />} onClick={() => onNewEvaluation(groupingId, groupingTitle)}>
                Nouvelle évaluation de groupe
              </Button>
            )}
          </div>
        </div>
      </div>

      {!active ? (
        <div className="mt-6 rounded-xl border border-dashed border-line-strong px-4 py-10 text-center">
          <p className="text-sm font-medium">Aucune évaluation pour ces groupes</p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-muted">
            Créez une évaluation de groupe avec ses cases de cote (Question 1, Question 2…). Elle compte comme une évaluation du cours : sa cote est le total des cases.
          </p>
        </div>
      ) : (
        <>
          {/* Recherche du groupe */}
          <div className="relative mt-5">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-faint" />
            <input
              ref={searchRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") (e.preventDefault(), setHi((h) => Math.min(results.length - 1, h + 1)));
                else if (e.key === "ArrowUp") (e.preventDefault(), setHi((h) => Math.max(0, h - 1)));
                else if ((e.key === "Enter" || e.key === "Tab") && results[hi] && q) (e.preventDefault(), choose(results[hi].g));
                else if (e.key === "Escape") setQ("");
              }}
              placeholder="Nom du groupe, ou d'un membre…"
              className="h-12 w-full rounded-xl border border-line bg-subtle pl-12 pr-14 text-base outline-none transition focus:border-brand-500 focus:bg-surface focus:ring-4 focus:ring-brand-500/10 sm:h-14 sm:text-lg"
            />
            <span className="absolute right-4 top-1/2 hidden -translate-y-1/2 sm:block">
              <Kbd>↵</Kbd>
            </span>
            {q && (
              <div className="scrollbar-thin absolute inset-x-0 top-full z-20 mt-2 max-h-[340px] overflow-y-auto rounded-xl border border-line bg-surface p-1.5">
                {results.map(({ g, hit }, i) => (
                  <button
                    key={g.id}
                    onMouseEnter={() => setHi(i)}
                    onClick={() => choose(g)}
                    className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left", i === hi ? "bg-accent-soft" : "hover:bg-hover")}
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-subtle text-muted">
                      <Users2 className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{g.name}</div>
                      <div className="truncate text-xs text-muted">{hit ? `contient ${hit.full_name}` : `${g.members.length} membre(s)`}</div>
                    </div>
                    <Badge tone={done(g) === g.members.length ? "green" : "gray"}>
                      {done(g)}/{g.members.length}
                    </Badge>
                    {i === hi && <CornerDownLeft className="h-4 w-4 text-accent" />}
                  </button>
                ))}
                {!results.length && <p className="px-3 py-6 text-center text-sm text-muted">Aucun groupe ne correspond à « {q} »</p>}
              </div>
            )}
          </div>

          {!group ? (
            <div className="mt-4">
              {!detail ? (
                <Loader label="Chargement des groupes…" size="md" className="py-10" />
              ) : (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {groups.map((g) => (
                    <button key={g.id} onClick={() => choose(g)} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5 text-left transition hover:border-brand-300 hover:bg-subtle">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold">{g.name}</div>
                        <div className="text-xs text-muted">{g.members.length} membre(s)</div>
                      </div>
                      <Badge tone={done(g) === g.members.length ? "green" : done(g) ? "blue" : "gray"}>
                        {done(g)}/{g.members.length}
                      </Badge>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="mt-4 overflow-hidden rounded-2xl border-2 border-brand-500/40">
              {/* En-tête du groupe */}
              <div className="flex flex-wrap items-center gap-2 border-b border-line bg-accent-soft/40 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-lg font-semibold">{group.name}</div>
                  <div className="text-xs text-muted">
                    {group.members.length} membre(s) · {done(group)} coté(s) · {active.label} /{Number(active.max_score)}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button disabled={idx <= 0} onClick={() => choose(groups[idx - 1])} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-hover disabled:opacity-30" aria-label="Groupe précédent">
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button disabled={idx >= groups.length - 1} onClick={() => choose(groups[idx + 1])} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-hover disabled:opacity-30" aria-label="Groupe suivant">
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button onClick={() => (setGroupId(null), searchRef.current?.focus())} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-hover" aria-label="Fermer">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Tout le groupe / membre par membre */}
              <label className={cn("flex cursor-pointer items-start gap-3 border-b border-line px-4 py-3 transition", whole ? "bg-brand-50/60 dark:bg-brand-500/10" : "bg-surface")}>
                <input type="checkbox" checked={whole} onChange={(e) => setWhole(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-brand-600)]" />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">Cote pour tout le groupe</span>
                  <span className="block text-xs text-muted">
                    {whole
                      ? "La cote tapée dans la case d'un membre est donnée à tous les membres (« abs » reste individuel)."
                      : "Membre par membre : chaque case ne concerne que son membre."}
                  </span>
                </span>
              </label>

              {/* Cases de cote */}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-subtle text-left text-xs text-muted">
                      <th className="sticky left-0 z-10 bg-subtle px-4 py-2 font-medium">Membre</th>
                      {columns.map((c) => (
                        <th key={c.id ?? "main"} className="w-24 min-w-24 px-1.5 py-2 text-center font-medium">
                          <div className="mx-auto max-w-24 truncate" title={c.label}>
                            {c.label}
                          </div>
                          <div className="text-[10px] font-normal text-faint">/{c.max}</div>
                        </th>
                      ))}
                      {crits.length > 0 && <th className="w-20 px-4 py-2 text-right font-medium">Total</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {group.members.map((m, row) => {
                      const g = gradeMap.get(m.id);
                      const parts = partMap.get(m.id) ?? {};
                      return (
                        <tr key={m.id}>
                          <td className="sticky left-0 z-10 bg-surface px-4 py-2">
                            <div className="flex min-w-0 max-w-[220px] items-center gap-2">
                              <Avatar name={m.full_name} src={m.avatar_url} size={28} />
                              <div className="min-w-0">
                                <div className="truncate font-medium">{m.full_name}</div>
                                <div className="flex items-center gap-1.5">
                                  <RoleBadge role={roleOf(group, m.id)} />
                                  {!roleOf(group, m.id) && <span className="truncate font-mono text-[11px] text-muted">{m.matricule || "—"}</span>}
                                </div>
                              </div>
                            </div>
                          </td>
                          {columns.map((c, col) => {
                            const v = g?.is_absent ? "abs" : c.id ? (parts[c.id] ?? null) : (g?.score ?? null);
                            return (
                              <td key={c.id ?? "main"} className="px-1.5 py-1.5">
                                <CellInput
                                  id={`gg-${row}-${col}`}
                                  value={v}
                                  max={c.max}
                                  onCommit={(p) => commit(m, c, p)}
                                  onNext={() => {
                                    // Tout le groupe : case suivante (question suivante) ; sinon membre suivant
                                    const next = whole ? document.getElementById(`gg-${row}-${col + 1}`) ?? document.getElementById(`gg-${row + 1}-0`) : document.getElementById(`gg-${row + 1}-${col}`);
                                    (next as HTMLInputElement | null)?.focus();
                                  }}
                                />
                              </td>
                            );
                          })}
                          {crits.length > 0 && (
                            <td className="px-4 py-2 text-right">
                              {g ? (
                                <b className={cn("tabular", g.is_absent ? "text-amber-600" : scoreTone(pct(g.score, Number(active.max_score))))}>{g.is_absent ? "ABS" : fmtScore(g.score)}</b>
                              ) : (
                                <span className="text-faint">—</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-[11px] text-muted">
                <span>
                  <Kbd>Entrée</Kbd> enregistre la case · « abs » = absent · « 15/20 » converti · vide = effacer
                </span>
                {idx < groups.length - 1 && (
                  <Button size="sm" variant="outline" onClick={() => choose(groups[idx + 1])} icon={<ChevronRight className="h-4 w-4" />}>
                    Groupe suivant
                  </Button>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

/** Case de cote : enregistrée à la validation (Entrée) ou en quittant la case. */
function CellInput({
  id,
  value,
  max,
  onCommit,
  onNext,
}: {
  id: string;
  value: number | string | null;
  max: number;
  onCommit: (p: { score: number | null; absent: boolean }) => void;
  onNext: () => void;
}) {
  const shown = value === null || value === undefined ? "" : typeof value === "string" ? value : String(value);
  const [text, setText] = useState(shown);
  const [err, setErr] = useState(false);
  const [tip, flash] = useBlockTip();
  const editing = useRef(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!editing.current) setText(shown);
  }, [shown]);

  const commit = () => {
    editing.current = false;
    if (text.trim() === shown) return true;
    const p = parseCell(text, max);
    if (p.error) {
      setErr(true);
      flash(p.error);
      return false;
    }
    setErr(false);
    onCommit(p);
    return true;
  };

  return (
    <>
    <ScoreTip anchor={ref} message={tip} />
    <input
      ref={ref}
      id={id}
      value={text}
      inputMode="decimal"
      onFocus={(e) => ((editing.current = true), e.target.select())}
      onChange={(e) => {
        const why = blockScoreTyping(e.target.value, max);
        if (why) return flash(why);
        setText(e.target.value);
        setErr(false);
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          if (commit()) onNext();
        }
        if (e.key === "Escape") (setText(shown), setErr(false), (editing.current = false), (e.target as HTMLInputElement).blur());
      }}
      aria-invalid={err}
      className="h-9 w-full min-w-16 rounded-lg border border-line bg-surface px-2 text-center font-semibold tabular outline-none focus:border-brand-500 focus:ring-3 focus:ring-brand-500/15 aria-[invalid=true]:border-amber-500 aria-[invalid=true]:ring-3 aria-[invalid=true]:ring-amber-500/20"
    />
    </>
  );
}
