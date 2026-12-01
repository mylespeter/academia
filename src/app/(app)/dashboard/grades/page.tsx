"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/lib/navigation";
import {
  CloudUpload,
  Loader2,
  CheckCircle2,
  CornerDownLeft,
  FileSpreadsheet,
  History,
  Keyboard,
  ListOrdered,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  User,
  UserX,
  Users,
  Users2,
  X,
} from "lucide-react";
import { PageHeader, Card } from "@/components/ui/layout";
import { Tabs } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Select, Switch } from "@/components/ui/form";
import { Avatar, Badge, EmptyState, Kbd, Progress, Loader, LoadingValue } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { AssessmentModal } from "@/components/assessment-modal";
import { useQuery } from "@/hooks/use-query";
import { useAssessments, useCourses, type UserRow } from "@/hooks/use-data";
import { onGradesSynced, pendingFor, pendingPartsFor, queueGrade, useGradeQueue } from "@/lib/grade-sync";
import dynamic from "next/dynamic";
// Onglet Groupe chargé seulement quand on l'ouvre (page de saisie plus légère)
const GroupGrading = dynamic(() => import("@/components/grades/group-grading").then((m) => m.GroupGrading), {
  loading: () => <Loader label="Chargement…" className="py-16" />,
});
import { ScoreTip, blockScoreTyping, useBlockTip } from "@/components/grades/warn-bubble";
import { GradeSyncStatus } from "@/components/grade-sync-status";
import { cn, fmtScore, fmtTime, normalize, relTime, scoreTone, pct } from "@/lib/utils";

type Student = UserRow;
type Grade = { student_id: string; score: number | null; is_absent: boolean; comment: string | null; updated_at: string; entered_by_name: string | null; source: string; parts?: Record<string, number> | null };
type Hist = {
  id: number;
  assessment_id: string;
  student_id: string;
  old_score: number | null;
  new_score: number | null;
  old_absent: boolean | null;
  new_absent: boolean | null;
  action: string;
  source: string | null;
  changed_at: string;
  student_name: string;
  matricule: string | null;
  assessment_label: string;
  max_score: number;
  changed_by_name: string | null;
  current_score: number | null;
  current_absent: boolean | null;
};

/** Index de recherche : nom, postnom, prénom (dans n'importe quel ordre), matricule, username. */
function rank(s: Student, q: string): number {
  const terms = normalize(q).split(/\s+/).filter(Boolean);
  if (!terms.length) return 0;
  const mat = normalize(s.matricule);
  const parts = [s.last_name, s.middle_name, s.first_name].map(normalize);
  const hay = `${parts.join(" ")} ${mat} ${normalize(s.username)} ${normalize(s.email)}`;
  if (!terms.every((t) => hay.includes(t))) return -1;
  let score = 0;
  const qq = normalize(q);
  if (mat && mat === qq) score += 1000;
  else if (mat && mat.startsWith(qq)) score += 400;
  for (const t of terms) {
    if (parts.some((p) => p === t)) score += 120;
    else if (parts.some((p) => p.startsWith(t))) score += 60;
    else if (parts.some((p) => p.split(/[\s-]/).some((w) => w.startsWith(t)))) score += 30;
  }
  if (parts[0].startsWith(terms[0])) score += 20;
  return score;
}

/** "12", "12,5", "15/20" (converti au maxima), "abs" / "a" → absent, "" → effacer */
function parseScore(raw: string, max: number): { score: number | null; absent: boolean; clear?: boolean; error?: string } {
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

function GradeEntry() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const { data: courses, loading: coursesLoading } = useCourses();
  const [courseId, setCourseId] = useState<string | null>(params.get("course"));
  const [assessmentId, setAssessmentId] = useState<string | null>(params.get("assessment"));
  /** Individuel : un étudiant à la fois. Groupe : tout un groupe de travail. */
  const [mode, setMode] = useState<"single" | "group">(params.get("mode") === "group" ? "group" : "single");
  const [groupingParam, setGroupingParam] = useState<string | null>(params.get("grouping"));
  const { data: assessments, loading: assessmentsLoading, refetch: refetchAssessments } = useAssessments(courseId);
  const { data: students, loading: studentsLoading } = useQuery<Student[]>(courseId ? `/api/courses/${courseId}/students` : null, {
    live: ["courses"],
    when: (s) => s.course_id === courseId,
  });
  const { data: grades } = useQuery<Grade[]>(assessmentId ? `/api/grades?assessment_id=${assessmentId}` : null, {
    live: ["grades"],
    when: (s) => s.assessment_id === assessmentId || (!s.assessment_id && s.course_id === courseId),
  });
  const [histScope, setHistScope] = useState<"assessment" | "course">("assessment");
  const { data: history, refetch: refetchHistory } = useQuery<Hist[]>(
    courseId ? `/api/grades/history?course_id=${courseId}${histScope === "assessment" && assessmentId ? `&assessment_id=${assessmentId}` : ""}&limit=80` : null,
    { live: ["grades"], when: (s) => s.course_id === courseId }
  );

  const [newA, setNewA] = useState(false);
  /** Nouvelle évaluation de groupe (depuis l'onglet Groupe). */
  const [newGroupEval, setNewGroupEval] = useState<{ groupingId: string; title: string } | null>(null);
  const onNewEvaluation = useCallback((groupingId: string, title: string) => setNewGroupEval({ groupingId, title }), []);
  const pickAssessment = useCallback((id: string) => setAssessmentId(id), []);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const [selected, setSelected] = useState<Student | null>(null);
  const [scoreText, setScoreText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [sequential, setSequential] = useState(false);
  const [tab, setTab] = useState<"history" | "missing" | "all">("history");
  const [last, setLast] = useState<{ student: Student; prev: Grade | null; next: { score: number | null; absent: boolean }; at: number } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const scoreRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Sélection par défaut
  useEffect(() => {
    if (!courseId && courses?.length) setCourseId(courses[0].id);
  }, [courses, courseId]);
  useEffect(() => {
    if (!assessments) return;
    if (!assessmentId || !assessments.some((a) => a.id === assessmentId)) setAssessmentId(assessments[assessments.length - 1]?.id ?? null);
  }, [assessments, assessmentId]);
  useEffect(() => {
    if (!courseId) return;
    const u = new URLSearchParams();
    u.set("course", courseId);
    if (assessmentId) u.set("assessment", assessmentId);
    if (mode === "group") {
      u.set("mode", "group");
      if (groupingParam) u.set("grouping", groupingParam);
    }
    router.replace(`/dashboard/grades?${u.toString()}`, { scroll: false });
  }, [courseId, assessmentId, mode, groupingParam, router]);

  const assessment = assessments?.find((a) => a.id === assessmentId) || null;
  const max = Number(assessment?.max_score ?? 10);
  /** Plusieurs cotations : la cote est la somme (2 cotations ou plus). */
  const crits = useMemo(() => ((assessment?.criteria?.length ?? 0) >= 2 ? assessment!.criteria! : []), [assessment]);
  // Cotes du serveur + saisies locales pas encore envoyées (la saisie locale gagne)
  const queue = useGradeQueue();
  const partMap = useMemo(() => {
    const m = new Map<string, Record<string, number | null>>();
    for (const g of grades || []) if (g.parts) m.set(g.student_id, { ...g.parts });
    for (const p of pendingPartsFor(queue, assessmentId).sort((a, b) => a.at - b.at)) {
      m.set(p.student_id, { ...(m.get(p.student_id) || {}), [p.criterion_id!]: p.score });
    }
    return m;
  }, [grades, queue, assessmentId]);
  const gradeMap = useMemo(() => {
    const m = new Map((grades || []).map((g) => [g.student_id, g]));
    const now = new Date().toISOString();
    // Cotations en attente : total recalculé tout de suite
    for (const p of pendingPartsFor(queue, assessmentId)) {
      const parts = Object.values(partMap.get(p.student_id) || {}).filter((x): x is number => x !== null && x !== undefined);
      const prev = m.get(p.student_id);
      if (!parts.length) m.delete(p.student_id);
      else m.set(p.student_id, { ...(prev || { comment: null, source: "manual" }), student_id: p.student_id, score: Math.round(parts.reduce((a, b) => a + Number(b), 0) * 100) / 100, is_absent: false, updated_at: now, entered_by_name: "vous" } as Grade);
    }
    for (const p of pendingFor(queue, assessmentId)) {
      if (p.score === null && !p.is_absent) m.delete(p.student_id);
      else m.set(p.student_id, { student_id: p.student_id, score: p.score, is_absent: p.is_absent, comment: null, updated_at: new Date(p.at).toISOString(), entered_by_name: "vous", source: "manual" });
    }
    return m;
  }, [grades, queue, assessmentId, partMap]);
  const pendingIds = useMemo(
    () => new Set([...pendingFor(queue, assessmentId), ...pendingPartsFor(queue, assessmentId)].map((p) => p.student_id)),
    [queue, assessmentId]
  );
  /** Saisie par cotation de l'étudiant sélectionné. */
  const [partText, setPartText] = useState<Record<string, string>>({});
  const partRefs = useRef<(HTMLInputElement | null)[]>([]);
  /** Infobulle : pourquoi une frappe est refusée (cote trop grande, lettre…). */
  const [tip, flash] = useBlockTip();
  const [tipAt, setTipAt] = useState<number>(-1);
  const tipRef = useRef<HTMLInputElement | null>(null);
  // Saisie refusée à la validation (ex. « 25/20 ») : simple infobulle sur la case, pas de message
  useEffect(() => {
    if (!err) return;
    tipRef.current = (document.activeElement as HTMLInputElement | null) ?? scoreRef.current;
    setTipAt((n) => n + 100);
    flash(err);
  }, [err, flash]);
  useEffect(() => onGradesSynced(() => refetchHistory()), [refetchHistory]);
  const sorted = useMemo(() => [...(students || [])].sort((a, b) => a.full_name.localeCompare(b.full_name, "fr")), [students]);
  const missing = sorted.filter((s) => !gradeMap.has(s.id));

  const results = useMemo(() => {
    if (!q.trim()) return [];
    return sorted
      .map((s) => ({ s, r: rank(s, q) }))
      .filter((x) => x.r >= 0)
      .sort((a, b) => b.r - a.r || a.s.full_name.localeCompare(b.s.full_name, "fr"))
      .slice(0, 12)
      .map((x) => x.s);
  }, [q, sorted]);

  useEffect(() => setHi(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${hi}"]`)?.scrollIntoView({ block: "nearest" });
  }, [hi]);

  const pick = useCallback(
    (s: Student) => {
      setSelected(s);
      const g = gradeMap.get(s.id);
      setScoreText(g ? (g.is_absent ? "abs" : String(g.score ?? "")) : "");
      const parts = partMap.get(s.id) || {};
      setPartText(Object.fromEntries(crits.map((c) => [c.id, g?.is_absent ? "abs" : parts[c.id] != null ? String(parts[c.id]) : ""])));
      setErr(null);
      setQ("");
      requestAnimationFrame(() => {
        const el = crits.length ? partRefs.current[0] : scoreRef.current;
        el?.focus();
        el?.select();
      });
    },
    [gradeMap, partMap, crits]
  );

  const backToSearch = () => {
    setSelected(null);
    setScoreText("");
    setErr(null);
    requestAnimationFrame(() => searchRef.current?.focus());
  };

  /** Enregistrement instantané : la cote part dans la file hors-ligne, envoyée en arrière-plan. */
  const persist = (s: Student, value: { score: number | null; absent: boolean }) => {
    if (!assessmentId) return false;
    queueGrade({ assessment_id: assessmentId, student_id: s.id, score: value.score, is_absent: value.absent, label: `${s.full_name} · ${assessment?.label ?? ""}` });
    return true;
  };

  /** Plusieurs cotations : chaque cotation modifiée part dans la file ; « abs » marque l'évaluation entière. */
  const saveParts = () => {
    if (!selected || !assessment) return;
    const g = gradeMap.get(selected.id) ?? null;
    const parts = partMap.get(selected.id) || {};
    const texts = crits.map((c) => (partText[c.id] ?? "").trim());
    if (texts.some((t) => ["a", "abs", "absent", "x"].includes(t.toLowerCase()))) {
      queueGrade({ assessment_id: assessment.id, student_id: selected.id, score: null, is_absent: true, label: `${selected.full_name} · ${assessment.label}` });
      setLast({ student: selected, prev: g, next: { score: null, absent: true }, at: Date.now() });
      return afterSave();
    }
    const parsed = crits.map((c, i) => ({ c, p: parseScore(texts[i], Number(c.max_score)) }));
    const bad = parsed.findIndex((x) => x.p.error);
    if (bad >= 0) {
      setErr(`${parsed[bad].c.label} : ${parsed[bad].p.error}`);
      partRefs.current[bad]?.select();
      return;
    }
    let total = 0;
    let any = false;
    for (const { c, p } of parsed) {
      const before = g?.is_absent ? null : parts[c.id] ?? null;
      if (p.score !== null) (total += p.score), (any = true);
      if (p.score === before && !g?.is_absent) continue;
      queueGrade({ assessment_id: assessment.id, criterion_id: c.id, student_id: selected.id, score: p.score, is_absent: false, label: `${selected.full_name} · ${assessment.label} · ${c.label}` });
    }
    setLast({ student: selected, prev: g, next: { score: any ? Math.round(total * 100) / 100 : null, absent: false }, at: Date.now() });
    afterSave();
  };

  const afterSave = () => {
    if (sequential && selected) {
      const idx = sorted.findIndex((s) => s.id === selected.id);
      const next = sorted.slice(idx + 1).find((s) => !gradeMap.has(s.id) && s.id !== selected.id);
      if (next) return pick(next);
    }
    backToSearch();
  };

  const save = () => {
    if (!selected || !assessment) return;
    if (crits.length) return saveParts();
    const p = parseScore(scoreText, max);
    if (p.error) {
      setErr(p.error);
      scoreRef.current?.select();
      return;
    }
    const prev = gradeMap.get(selected.id) ?? null;
    if (!persist(selected, { score: p.score, absent: p.absent })) return;
    setLast({ student: selected, prev, next: { score: p.score, absent: p.absent }, at: Date.now() });
    if (sequential) {
      const idx = sorted.findIndex((s) => s.id === selected.id);
      const next = sorted.slice(idx + 1).find((s) => !gradeMap.has(s.id) && s.id !== selected.id);
      if (next) return pick(next);
    }
    backToSearch();
  };

  const undo = useCallback(() => {
    if (!last) return;
    if (crits.length) {
      toast.info("Annulation indisponible", "Avec plusieurs cotations, rouvrez l'étudiant pour corriger.");
      setLast(null);
      return;
    }
    const prev = last.prev;
    const ok = persist(last.student, prev ? { score: prev.score, absent: prev.is_absent } : { score: null, absent: false });
    if (ok) toast.info("Saisie annulée", last.student.full_name);
    setLast(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last, gradeMap, crits]);

  // Raccourcis globaux : "/" → recherche, Ctrl+Z → annuler la dernière saisie
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA") {
        e.preventDefault();
        backToSearch();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && tag !== "TEXTAREA" && !(tag === "INPUT" && (e.target as HTMLInputElement).value)) {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [undo]);

  useEffect(() => {
    if (assessmentId) backToSearch();
  }, [assessmentId]);

  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHi((h) => Math.min(results.length - 1, h + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHi((h) => Math.max(0, h - 1));
    } else if ((e.key === "Enter" || e.key === "Tab") && results[hi]) {
      e.preventDefault();
      pick(results[hi]);
    } else if (e.key === "Escape") setQ("");
  };

  const graded = (students?.length ?? 0) - missing.length;
  const avg = (() => {
    const xs = (grades || []).filter((g) => g.score !== null).map((g) => Number(g.score));
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  })();
  const current = selected ? gradeMap.get(selected.id) : null;

  return (
    <>
      <PageHeader
        title="Saisie des cotes"
        description="Recherchez un étudiant, tapez sa cote, validez avec Entrée — puis continuez avec le suivant."
        actions={
          <>
            <GradeSyncStatus />
            {courseId && (
              <Link href={`/dashboard/grades/sheet?course=${courseId}`}>
                <Button size="sm" icon={<FileSpreadsheet className="h-4 w-4" />}>
                  Fiche de cotation
                </Button>
              </Link>
            )}
          </>
        }
      />

      {/* ───── Sélection cours / évaluation ───── */}
      <Card className="mb-6 p-4">
        <div className="flex flex-wrap items-end gap-4">
          <div className="w-full sm:w-80">
            <label className="mb-1.5 block text-xs font-medium text-muted">Cours</label>
            <Select value={courseId || ""} onChange={(e) => (setCourseId(e.target.value), setAssessmentId(null))}>
              {(courses || []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
            </Select>
          </div>
          {mode !== "group" && (
          <div className="min-w-0 flex-1">
            <label className="mb-1.5 block text-xs font-medium text-muted">Évaluation</label>
            <div className="flex flex-wrap items-center gap-1.5">
              {(assessments || []).map((a) => (
                <button
                  key={a.id}
                  onClick={() => setAssessmentId(a.id)}
                  className={cn(
                    "inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-[13px] font-medium transition",
                    a.id === assessmentId ? "border-primary bg-primary text-primary-fg" : "border-line bg-surface hover:bg-hover"
                  )}
                >
                  <span className="h-2 w-2 rounded-full" style={{ background: a.category_color }} />
                  {a.label}
                  {a.grouping_id && <Users2 className="h-3.5 w-3.5 opacity-70" aria-label="Évaluation de groupe" />}
                  <span className={cn("text-xs", a.id === assessmentId ? "opacity-70" : "text-muted")}>/{a.max_score}</span>
                </button>
              ))}
              <Button size="md" variant="outline" icon={<Plus className="h-4 w-4" />} onClick={() => setNewA(true)} disabled={!courseId}>
                Nouvelle
              </Button>
            </div>
          </div>
          )}
        </div>
        {assessment && (
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-line pt-4 text-sm">
            <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
              <span className="shrink-0 whitespace-nowrap text-muted">Progression</span>
              <Progress value={students?.length ? (graded / students.length) * 100 : 0} tone={missing.length ? "blue" : "green"} className="min-w-16 flex-1 sm:w-40 sm:flex-none" />
              <b className="shrink-0 whitespace-nowrap tabular">
                <LoadingValue loading={!students || (!!assessmentId && !grades)} size="xs">
                  {graded}/{students?.length ?? 0}
                </LoadingValue>
              </b>
            </div>
            <div>
              <span className="text-muted">Moyenne </span>
              <b className={cn("tabular", scoreTone(pct(avg, max)))}>{avg != null ? `${fmtScore(avg)} / ${max}` : "—"}</b>
            </div>
            <div>{assessment.is_published ? <Badge tone="green" dot>Visible par les étudiants</Badge> : <Badge tone="gray" dot>Masquée aux étudiants</Badge>}</div>
            <div className="w-full sm:ml-auto sm:w-auto">
              <Switch size="sm" checked={sequential} onChange={setSequential} label={<span className="text-[13px]">Mode séquentiel (enchaîner les manquants)</span>} />
            </div>
          </div>
        )}
      </Card>

      {!!courses?.length && courseId && (
        <div className="mb-4">
          <Tabs
            value={mode}
            onChange={setMode}
            items={[
              { value: "single", label: "Individuel", icon: <User className="h-4 w-4" /> },
              { value: "group", label: "Groupe", icon: <Users2 className="h-4 w-4" /> },
            ]}
          />
        </div>
      )}

      {(coursesLoading && !courses) || (courseId && assessmentsLoading && !assessments) ? (
        <Loader label="Chargement des cours et évaluations…" className="min-h-[40vh]" />
      ) : !courses?.length ? (
        <Card>
          <EmptyState icon={<Users className="h-5 w-5" />} title="Aucun cours" description="Créez un cours ou demandez à l'administration de vous en assigner un." />
        </Card>
      ) : !assessment && mode === "group" && courseId ? (
        <GroupGrading
          courseId={courseId}
          assessment={null}
          assessments={assessments || []}
          onAssessment={pickAssessment}
          onNewEvaluation={onNewEvaluation}
          gradeMap={gradeMap}
          partMap={partMap}
          initialGrouping={groupingParam}
          onGroupingChange={setGroupingParam}
        />
      ) : !assessment ? (
        <Card>
          <EmptyState
            icon={<ListOrdered className="h-5 w-5" />}
            title="Aucune évaluation"
            description="Créez une évaluation (Interrogation, TD, TP, Examen…) avec son maxima pour commencer la saisie."
            action={
              <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setNewA(true)}>
                Nouvelle évaluation
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_440px]">
          <div className="min-w-0 space-y-3">
          {mode === "group" && courseId ? (
            <GroupGrading
              courseId={courseId}
              assessment={assessment}
              assessments={assessments || []}
              onAssessment={pickAssessment}
              onNewEvaluation={onNewEvaluation}
              gradeMap={gradeMap}
              partMap={partMap}
              initialGrouping={groupingParam}
              onGroupingChange={setGroupingParam}
            />
          ) : (
          /* ───── Panneau de saisie ───── */
          <Card className="p-5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-faint" />
              <input
                ref={searchRef}
                autoFocus
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  if (selected) setSelected(null);
                }}
                onKeyDown={onSearchKey}
                placeholder="Nom, postnom, prénom ou matricule…"
                className="h-14 w-full rounded-xl border border-line bg-subtle pl-12 pr-24 text-lg outline-none transition focus:border-brand-500 focus:bg-surface focus:ring-4 focus:ring-brand-500/10"
              />
              <span className="absolute right-4 top-1/2 flex -translate-y-1/2 items-center gap-2">
                {studentsLoading && <Loader2 className="h-4 w-4 animate-spin text-faint" aria-label="Chargement des étudiants" />}
                <Kbd>/</Kbd>
              </span>
              {q && (
                <div ref={listRef} className="scrollbar-thin absolute inset-x-0 top-full z-20 mt-2 max-h-[360px] overflow-y-auto rounded-xl border border-line bg-surface p-1.5">
                  {results.map((s, i) => {
                    const g = gradeMap.get(s.id);
                    return (
                      <button
                        key={s.id}
                        data-idx={i}
                        onMouseEnter={() => setHi(i)}
                        onClick={() => pick(s)}
                        className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left", i === hi ? "bg-accent-soft" : "hover:bg-hover")}
                      >
                        <Avatar name={s.full_name} src={s.avatar_url} size={32} />
                        <div className="min-w-0 flex-1">
                          <Highlight text={s.full_name} q={q} />
                          <div className="text-xs text-muted">
                            {s.matricule ? <Highlight text={s.matricule} q={q} className="font-mono" /> : "—"} {s.promotion && `· ${s.promotion}`}
                          </div>
                        </div>
                        {g ? (
                          <Badge tone={g.is_absent ? "amber" : "green"}>{g.is_absent ? "Absent" : `${fmtScore(g.score)}/${max}`}</Badge>
                        ) : (
                          <Badge tone="gray">à coter</Badge>
                        )}
                        {i === hi && <CornerDownLeft className="h-4 w-4 text-accent" />}
                      </button>
                    );
                  })}
                  {!results.length && <p className="px-3 py-6 text-center text-sm text-muted">Aucun étudiant ne correspond à « {q} »</p>}
                </div>
              )}
            </div>

            {selected ? (
              <div className="mt-6 animate-[var(--animate-in)] rounded-2xl border-2 border-brand-500/40 bg-accent-soft/40 p-5">
                <div className="flex items-start gap-4">
                  <Avatar name={selected.full_name} src={selected.avatar_url} size={52} />
                  <div className="min-w-0 flex-1">
                    <div className="text-lg font-semibold">{selected.full_name}</div>
                    <div className="text-sm text-muted">
                      <span className="font-mono">{selected.matricule || "—"}</span> {selected.promotion && `· ${selected.promotion}`}
                    </div>
                    {current && (
                      <div className="mt-1 text-xs text-muted">
                        Cote actuelle : <b>{current.is_absent ? "Absent" : `${fmtScore(current.score)}/${max}`}</b> · {relTime(current.updated_at)}
                        {current.entered_by_name && ` par ${current.entered_by_name}`}
                      </div>
                    )}
                  </div>
                  <button onClick={backToSearch} className="rounded-lg p-1 text-muted hover:bg-hover hover:text-fg">
                    <X className="h-5 w-5" />
                  </button>
                </div>
                {crits.length ? (
                  <div className="mt-5">
                    <div className="grid gap-2 sm:grid-cols-2">
                      {crits.map((c, i) => (
                        <label key={c.id} className="block">
                          <span className="mb-1 block truncate text-xs font-medium text-muted">{c.label}</span>
                          <span className="relative block">
                            <input
                              ref={(el) => {
                                partRefs.current[i] = el;
                              }}
                              value={partText[c.id] ?? ""}
                              inputMode="decimal"
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => {
                                const why = blockScoreTyping(e.target.value, Number(c.max_score));
                                if (why) {
                                  tipRef.current = partRefs.current[i];
                                  setTipAt(i);
                                  return flash(why);
                                }
                                setPartText({ ...partText, [c.id]: e.target.value });
                                setErr(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  // Entrée : cotation suivante, puis enregistrement sur la dernière
                                  if (i < crits.length - 1) partRefs.current[i + 1]?.focus();
                                  else save();
                                }
                                if (e.key === "Escape") {
                                  e.preventDefault();
                                  backToSearch();
                                }
                              }}
                              placeholder="—"
                              className="h-12 w-full rounded-xl border border-line bg-surface px-4 pr-14 text-xl font-semibold tabular outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15"
                            />
                            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-muted">/ {Number(c.max_score)}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                    <div className="mt-3 flex items-center gap-3">
                      <div className="flex-1 text-sm text-muted">
                        Total :{" "}
                        <b className="text-fg tabular">
                          {(() => {
                            const xs = crits.map((c) => Number(String(partText[c.id] ?? "").replace(",", "."))).filter((x) => !Number.isNaN(x));
                            const filled = crits.some((c) => (partText[c.id] ?? "").trim() && !Number.isNaN(Number(String(partText[c.id]).replace(",", "."))));
                            return filled ? fmtScore(Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100) : "—";
                          })()}
                        </b>{" "}
                        / {max}
                      </div>
                      <Button variant="primary" size="lg" onClick={save} icon={<CornerDownLeft className="h-5 w-5" />}>
                        Valider
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-5 flex items-center gap-3">
                  <div className="relative flex-1">
                    <input
                      ref={scoreRef}
                      value={scoreText}
                      inputMode="decimal"
                      onChange={(e) => {
                        const why = blockScoreTyping(e.target.value, max);
                        if (why) {
                          tipRef.current = scoreRef.current;
                          setTipAt(-1);
                          return flash(why);
                        }
                        setScoreText(e.target.value);
                        setErr(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          save();
                        }
                        if (e.key === "Escape") {
                          e.preventDefault();
                          backToSearch();
                        }
                      }}
                      placeholder="Cote"
                      aria-invalid={!!err}
                      className="h-16 w-full rounded-xl border border-line bg-surface px-5 text-3xl font-semibold tabular outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 aria-[invalid=true]:border-amber-500"
                    />
                    <span className="absolute right-5 top-1/2 -translate-y-1/2 text-xl text-muted">/ {max}</span>
                  </div>
                  <Button variant="primary" size="lg" className="h-16 px-6" onClick={save} icon={<CornerDownLeft className="h-5 w-5" />}>
                    Valider
                  </Button>
                </div>
                )}
                <ScoreTip key={tipAt} anchor={tipRef} message={tip} />
                {(
                  <p className="mt-2 text-xs text-muted">
                    <Kbd>Entrée</Kbd> {crits.length ? "cotation suivante / valider" : "valider"} · <Kbd>Échap</Kbd> annuler · « abs » = absent · « 15/20 » converti · vide = effacer
                  </p>
                )}
              </div>
            ) : (
              <div className="mt-6 rounded-2xl border border-dashed border-line p-6">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Keyboard className="h-4 w-4 text-accent" /> Saisie rapide au clavier
                </div>
                <ol className="mt-3 grid gap-2 text-sm text-muted sm:grid-cols-2">
                  <li>
                    1. Tapez un nom ou un matricule, <Kbd>↑</Kbd> <Kbd>↓</Kbd> pour choisir
                  </li>
                  <li>
                    2. <Kbd>Entrée</Kbd> pour sélectionner l&apos;étudiant
                  </li>
                  <li>
                    3. Tapez la cote puis <Kbd>Entrée</Kbd> pour enregistrer
                  </li>
                  <li>
                    4. Le curseur revient à la recherche · <Kbd>Ctrl</Kbd>+<Kbd>Z</Kbd> annule
                  </li>
                </ol>
              </div>
            )}

            {last && Date.now() - last.at < 60_000 && (
              <div className="mt-4 flex items-center gap-3 rounded-xl bg-success-50 px-4 py-3 text-sm text-success-700 dark:bg-success-500/10 dark:text-success-400">
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                <span className="flex-1">
                  <b>{last.student.full_name}</b> : {last.next.absent ? "Absent" : last.next.score === null ? "cote effacée" : `${fmtScore(last.next.score)} / ${max}`}
                  {last.prev && <span className="opacity-70"> (avant : {last.prev.is_absent ? "Absent" : fmtScore(last.prev.score)})</span>}
                </span>
                <button onClick={undo} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium hover:bg-success-100 dark:hover:bg-success-500/20">
                  <RotateCcw className="h-3.5 w-3.5" /> Annuler
                </button>
              </div>
            )}
          </Card>
          )}
          </div>

          {/* ───── Historique / manquants / tous ───── */}
          <Card className="flex max-h-[calc(100vh-180px)] flex-col overflow-hidden">
            <div className="px-4 pt-3">
              <Tabs
                value={tab}
                onChange={setTab}
                items={[
                  { value: "history", label: "Historique", icon: <History className="h-4 w-4" /> },
                  { value: "missing", label: "Manquants", icon: <UserX className="h-4 w-4" />, count: missing.length },
                  { value: "all", label: "Tous", icon: <Users className="h-4 w-4" />, count: students?.length },
                ]}
              />
            </div>
            <div className="scrollbar-thin flex-1 overflow-y-auto">
              {tab === "history" && (
                <>
                  <div className="flex items-center justify-between px-4 py-2 text-xs text-muted">
                    <span>Dernières saisies (temps réel)</span>
                    <Select size="sm" value={histScope} onChange={(e) => setHistScope(e.target.value as typeof histScope)} className="w-40">
                      <option value="assessment">Cette évaluation</option>
                      <option value="course">Tout le cours</option>
                    </Select>
                  </div>
                  {(history || []).map((h) => (
                    <HistoryRow
                      key={h.id}
                      h={h}
                      onEdit={() => {
                        if (h.assessment_id !== assessmentId) setAssessmentId(h.assessment_id);
                        const s = students?.find((x) => x.id === h.student_id);
                        if (s) setTimeout(() => pick(s), h.assessment_id !== assessmentId ? 300 : 0);
                      }}
                    />
                  ))}
                  {!history && assessmentId && <Loader label="Chargement de l’historique…" size="md" className="py-10" />}
                  {history && !history.length && <p className="px-4 py-10 text-center text-sm text-muted">Aucune saisie pour l&apos;instant</p>}
                </>
              )}
              {tab === "missing" &&
                (missing.length ? (
                  missing.map((s) => <StudentLine key={s.id} s={s} onClick={() => pick(s)} />)
                ) : (
                  <EmptyState icon={<CheckCircle2 className="h-5 w-5" />} title="Tout est coté !" description="Tous les étudiants inscrits ont une cote pour cette évaluation." />
                ))}
              {tab === "all" &&
                sorted.map((s) => {
                  const g = gradeMap.get(s.id);
                  return (
                    <StudentLine
                      key={s.id}
                      s={s}
                      onClick={() => pick(s)}
                      right={
                        g ? (
                          <span className="inline-flex items-center gap-1.5">
                            {pendingIds.has(s.id) && <CloudUpload className="h-3.5 w-3.5 text-faint" aria-label="En attente d'envoi" />}
                            <span className={cn("text-sm font-semibold tabular", g.is_absent ? "text-amber-600" : scoreTone(pct(g.score, max)))}>{g.is_absent ? "ABS" : fmtScore(g.score)}</span>
                          </span>
                        ) : (
                          <span className="text-xs text-faint">—</span>
                        )
                      }
                    />
                  );
                })}
            </div>
          </Card>
        </div>
      )}

      {courseId && (
        <AssessmentModal
          open={newA}
          onClose={() => setNewA(false)}
          courseId={courseId}
          existing={assessments || []}
          onSaved={(id) => {
            refetchAssessments();
            setAssessmentId(id);
          }}
        />
      )}
      {courseId && (
        <AssessmentModal
          open={!!newGroupEval}
          onClose={() => setNewGroupEval(null)}
          courseId={courseId}
          existing={assessments || []}
          groupingId={newGroupEval?.groupingId}
          groupingTitle={newGroupEval?.title}
          onSaved={(id) => {
            refetchAssessments();
            setAssessmentId(id);
          }}
        />
      )}
    </>
  );
}

function StudentLine({ s, onClick, right }: { s: Student; onClick: () => void; right?: React.ReactNode }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 border-b border-line px-4 py-2.5 text-left last:border-0 hover:bg-subtle">
      <Avatar name={s.full_name} src={s.avatar_url} size={28} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm">{s.full_name}</div>
        <div className="truncate font-mono text-[11px] text-muted">{s.matricule || "—"}</div>
      </div>
      {right ?? <Pencil className="h-3.5 w-3.5 text-faint" />}
    </button>
  );
}

function HistoryRow({ h, onEdit }: { h: Hist; onEdit: () => void }) {
  const fmt = (score: number | null, absent: boolean | null) => (absent ? "ABS" : score === null ? "∅" : fmtScore(score));
  const changed = h.action === "update";
  const outdated = h.action !== "delete" && (h.current_score !== h.new_score || h.current_absent !== h.new_absent);
  return (
    <div className={cn("group flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-0", outdated && "opacity-55")}>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{h.student_name}</div>
        <div className="truncate text-[11px] text-muted">
          {h.assessment_label} · {fmtTime(h.changed_at)} · {h.changed_by_name || "système"}
          {h.source && h.source !== "manual" && ` · ${h.source === "exam" ? "test en ligne" : "import"}`}
        </div>
      </div>
      <div className="text-right text-sm tabular">
        {changed && <span className="mr-1 text-xs text-faint line-through">{fmt(h.old_score, h.old_absent)}</span>}
        {h.action === "delete" ? (
          <Badge tone="red">supprimée</Badge>
        ) : (
          <b className={scoreTone(pct(h.new_score, h.max_score))}>{fmt(h.new_score, h.new_absent)}</b>
        )}
        <span className="text-xs text-muted">/{h.max_score}</span>
      </div>
      <button onClick={onEdit} title="Modifier" className="rounded-md p-1 text-faint opacity-0 transition hover:bg-hover hover:text-fg group-hover:opacity-100">
        <Pencil className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function Highlight({ text, q, className }: { text: string; q: string; className?: string }) {
  const terms = normalize(q).split(/\s+/).filter(Boolean);
  if (!terms.length) return <span className={className}>{text}</span>;
  const n = normalize(text);
  const marks = new Array(text.length).fill(false);
  for (const t of terms) {
    let i = n.indexOf(t);
    while (i >= 0) {
      for (let k = i; k < i + t.length; k++) marks[k] = true;
      i = n.indexOf(t, i + 1);
    }
  }
  const out: React.ReactNode[] = [];
  let buf = "";
  let on = false;
  text.split("").forEach((ch, i) => {
    if (marks[i] !== on) {
      if (buf) out.push(on ? <mark key={i} className="rounded bg-brand-100 px-0.5 text-inherit dark:bg-brand-500/30">{buf}</mark> : buf);
      buf = "";
      on = marks[i];
    }
    buf += ch;
  });
  if (buf) out.push(on ? <mark key="e" className="rounded bg-brand-100 px-0.5 text-inherit dark:bg-brand-500/30">{buf}</mark> : buf);
  return <span className={cn("text-sm", className)}>{out}</span>;
}

export default function Page() {
  return (
    <Suspense>
      <GradeEntry />
    </Suspense>
  );
}
