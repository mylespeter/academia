"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/lib/navigation";
import Link from "next/link";
import { CloudUpload, Eye, EyeOff, FileDown, FileUp, Hash, Laptop, Mail, Plus, User, Users2 } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { PageHeader, Card } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { Badge, EmptyState, Loader } from "@/components/ui/feedback";
import { useConfirm } from "@/components/ui/overlay";
import { useToast } from "@/components/ui/toast";
import { AssessmentModal } from "@/components/assessment-modal";
import { useQuery } from "@/hooks/use-query";
import { useAssessments, useCourses } from "@/hooks/use-data";
import { api } from "@/lib/client";
import { pendingFor, queueGrade, useGradeQueue } from "@/lib/grade-sync";
import { GradeSyncStatus } from "@/components/grade-sync-status";
import { cn, fmtScore, scoreTone } from "@/lib/utils";
import { ExportModal } from "./export-modal";
import { ImportModal } from "./import-modal";
import type { Sheet, SheetStudent } from "./types";
import { ScoreTip, blockScoreTyping, useBlockTip } from "@/components/grades/warn-bubble";
import { WeightsCard } from "./weights";
import { computeRow, weightCategories, weightingActive, type RowResult } from "@/lib/weighting";

type Row = SheetStudent & {
  cells: Record<string, { score: number | null; is_absent: boolean } | undefined>;
  /** Cases de cote : `${criterion_id}` → cote. */
  parts: Record<string, number>;
  total: number;
  max: number;
  pct: number | null;
  onScale: number | null;
  byCat: RowResult["byCat"];
  pending: Set<string>;
};

function SheetPage() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const confirm = useConfirm();
  const { data: courses } = useCourses();
  const [courseId, setCourseId] = useState<string | null>(params.get("course"));
  const { data: sheet, loading, refetch, mutate } = useQuery<Sheet>(courseId ? `/api/grades/sheet?course_id=${courseId}` : null, {
    live: ["grades", "assessments", "courses", "attempts", "exams"],
    when: (s) => !s.course_id || s.course_id === courseId,
  });
  const { data: assessmentsFull } = useAssessments(courseId);
  const [exportOpen, setExportOpen] = useState<{ open: boolean; students?: string[] }>({ open: false });
  const [importOpen, setImportOpen] = useState(false);
  const [newA, setNewA] = useState(false);

  useEffect(() => {
    if (!courseId && courses?.length) setCourseId(courses[0].id);
  }, [courses, courseId]);
  useEffect(() => {
    if (courseId) router.replace(`/dashboard/grades/sheet?course=${courseId}`, { scroll: false });
  }, [courseId, router]);

  const queue = useGradeQueue();
  const scale = sheet?.scale ?? 10;
  // Colonnes comptées dans la fiche (totaux, export)
  const included = useMemo(() => (sheet ? sheet.assessments.filter((a) => a.include_in_sheet) : []), [sheet]);

  const rows: Row[] = useMemo(() => {
    if (!sheet) return [];
    const g = new Map<string, { score: number | null; is_absent: boolean }>(sheet.grades.map((x) => [`${x.assessment_id}:${x.student_id}`, x]));
    // Saisies locales en attente d'envoi
    const pend = new Set<string>();
    for (const a of sheet.assessments) {
      if (a.kind !== "assessment") continue;
      for (const p of pendingFor(queue, a.id)) {
        const key = `${a.id}:${p.student_id}`;
        pend.add(key);
        if (p.score === null && !p.is_absent) g.delete(key);
        else g.set(key, { score: p.score, is_absent: p.is_absent });
      }
    }
    const weights = sheet.weights ?? [];
    const partsBy = new Map<string, Record<string, number>>();
    for (const p of sheet.parts ?? []) (partsBy.get(p.student_id) || partsBy.set(p.student_id, {}).get(p.student_id)!)[p.criterion_id] = Number(p.score);
    return sheet.students.map((s) => {
      const cells: Row["cells"] = {};
      const pending = new Set<string>();
      for (const a of sheet.assessments) {
        if (pend.has(`${a.id}:${s.id}`)) pending.add(a.id);
        const x0 = g.get(`${a.id}:${s.id}`);
        cells[a.id] = x0 ? { score: x0.score, is_absent: x0.is_absent } : undefined;
      }
      // Totaux : pondérés par type si une pondération est définie
      const r = computeRow(included, (id) => cells[id], weights, scale);
      return { ...s, cells, parts: partsBy.get(s.id) ?? {}, ...r, pending };
    });
  }, [sheet, queue, included, scale]);

  /** Saisie dans la grille : instantanée, envoyée en arrière-plan (file hors-ligne). */
  const saveCell = async (studentId: string, assessmentId: string, value: { score: number | null; is_absent: boolean }) => {
    const st = sheet?.students.find((x) => x.id === studentId);
    const a = sheet?.assessments.find((x) => x.id === assessmentId);
    queueGrade({ assessment_id: assessmentId, student_id: studentId, score: value.score, is_absent: value.is_absent, label: `${st?.full_name ?? ""} · ${a?.short ?? ""}` });
    return true;
  };

  /** Inclure / exclure une colonne de la fiche. */
  const toggleColumn = async (id: string, include: boolean) => {
    if (!courseId) return;
    mutate((s) => (s ? { ...s, assessments: s.assessments.map((a) => (a.id === id ? { ...a, include_in_sheet: include } : a)) } : s));
    try {
      await api("/api/grades/sheet", { method: "PATCH", body: { course_id: courseId, columns: [{ id, include }] } });
    } catch (e) {
      toast.error((e as Error).message);
      refetch();
    }
  };

  const columns: Column<Row>[] = useMemo(() => {
    if (!sheet) return [];
    const base: Column<Row>[] = [
      { id: "matricule", header: "Matricule", icon: <Hash />, accessor: (r) => r.matricule, filter: "text", width: 120, cell: (r) => <span className="font-mono text-[13px]">{r.matricule || "—"}</span> },
      { id: "name", header: "Nom complet", icon: <User />, accessor: (r) => r.full_name, hideable: false, minWidth: 220, cell: (r) => <span className="font-medium">{r.full_name}</span> },
      { id: "last_name", header: "Nom", accessor: (r) => r.last_name, hidden: true },
      { id: "middle_name", header: "Postnom", accessor: (r) => r.middle_name, hidden: true },
      { id: "first_name", header: "Prénom", accessor: (r) => r.first_name, hidden: true },
      { id: "promotion", header: "Promotion", accessor: (r) => r.promotion, filter: "select", hidden: true },
    ];
    const critOf = (id: string) => (sheet.criteria ?? []).filter((c) => c.assessment_id === id);
    const ac: Column<Row>[] = included.flatMap((a) => {
      const crit = critOf(a.id);
      const isGroup = !!a.grouping_id;
      const icon =
        a.kind === "exam" ? (
          <Laptop className="text-success-600" />
        ) : isGroup ? (
          <Users2 className="text-accent" />
        ) : (
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: a.category_color }} />
        );
      // Cases de cote (Question 1, Question 2…) : une colonne chacune, en lecture seule
      const cases: Column<Row>[] =
        crit.length >= 2
          ? crit.map((c) => ({
              id: `c:${c.id}`,
              header: `${a.short} · ${c.label} /${Number(c.max_score)}`,
              icon,
              accessor: (r: Row) => (r.cells[a.id]?.is_absent ? -1 : r.parts[c.id] ?? null),
              filter: "number" as const,
              align: "center" as const,
              width: 120,
              exportValue: (r: Row) => (r.cells[a.id]?.is_absent ? "ABS" : r.parts[c.id] ?? ""),
              cell: (r: Row) => <ReadOnlyCell value={r.cells[a.id]?.is_absent ? r.cells[a.id] : r.parts[c.id] != null ? { score: r.parts[c.id], is_absent: false } : undefined} max={Number(c.max_score)} />,
            }))
          : [];
      return [
        ...cases,
        {
          id: `a:${a.id}`,
          header: crit.length >= 2 ? `${a.short} total /${Number(a.max_score)}` : `${a.short} /${Number(a.max_score)}`,
          icon,
          accessor: (r) => (r.cells[a.id]?.is_absent ? -1 : r.cells[a.id]?.score ?? null),
          filter: "number",
          align: "center",
          width: 110,
          exportValue: (r) => (r.cells[a.id]?.is_absent ? "ABS" : r.cells[a.id]?.score ?? ""),
          cell: (r, i) =>
            a.kind === "exam" || (a.criteria_count ?? 0) >= 2 ? (
              <ReadOnlyCell value={r.cells[a.id]} max={Number(a.max_score)} />
            ) : (
              <ScoreCell row={i} col={a.id} value={r.cells[a.id]} max={Number(a.max_score)} pending={r.pending.has(a.id)} onSave={(v) => saveCell(r.id, a.id, v)} />
            ),
        } as Column<Row>,
      ];
    });
    const weighted = weightingActive(sheet.weights);
    const cats = weightCategories(included, sheet.weights);
    // Pondération : la part de chaque type (ex. « TD & TP /15 »)
    const catCols: Column<Row>[] = weighted
      ? cats
          .filter((c) => c.percent > 0)
          .map((c) => ({
            id: `w:${c.key}`,
            header: `${c.name} /${c.percent}`,
            icon: <span className="inline-block h-2 w-2 rounded-full" style={{ background: c.color }} />,
            accessor: (r: Row) => r.byCat[c.key]?.points ?? null,
            filter: "number" as const,
            align: "right" as const,
            width: 120,
            cell: (r: Row) => <span className="tabular text-muted">{r.byCat[c.key]?.points != null ? fmtScore(r.byCat[c.key].points) : "—"}</span>,
          }))
      : [];
    const tail: Column<Row>[] = [
      ...catCols,
      {
        id: "total",
        header: weighted ? "Total brut" : "Total",
        hidden: weighted,
        accessor: (r) => r.total,
        filter: "number",
        align: "right",
        width: 120,
        cell: (r) => (
          <span>
            <b className="tabular">{fmtScore(r.total)}</b>
            <span className="text-xs text-muted"> / {fmtScore(r.max)}</span>
          </span>
        ),
      },
      { id: "pct", header: weighted ? "Total /100" : "%", accessor: (r) => (r.pct != null ? Math.round(r.pct * 10) / 10 : null), filter: "number", align: "right", width: weighted ? 100 : 80, cell: (r) => <b className={cn("tabular", scoreTone(r.pct))}>{r.pct != null ? fmtScore(r.pct, weighted ? 2 : 1) : "—"}</b> },
      {
        id: "scale",
        header: `Note /${scale}`,
        accessor: (r) => (r.onScale != null ? Math.round(r.onScale * 100) / 100 : null),
        filter: "number",
        align: "right",
        width: 100,
        cell: (r) => <span className={cn("tabular", scoreTone(r.onScale != null ? (r.onScale / scale) * 100 : null))}>{r.onScale != null ? fmtScore(r.onScale) : "—"}</span>,
      },
      { id: "missing", header: "Cotes manquantes", accessor: (r) => included.filter((a) => !r.cells[a.id]).length, filter: "number", align: "right", hidden: true },
    ];
    return [...base, ...ac, ...tail];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet, included, scale]);

  const sendEmails = async (ids: string[]) => {
    if (!courseId) return;
    if (!(await confirm({ title: `Envoyer les cotes par e-mail ?`, message: `${ids.length} étudiant(s) recevront le relevé de leurs cotes publiées pour ce cours.`, confirmLabel: "Envoyer" }))) return;
    try {
      const r = await api<{ sent: number; failed: { name: string; reason: string }[] }>("/api/grades/email", { body: { course_id: courseId, student_ids: ids } });
      toast.success(`${r.sent} e-mail(s) envoyé(s)`, r.failed.length ? `${r.failed.length} échec(s) : ${r.failed.slice(0, 3).map((f) => `${f.name} (${f.reason})`).join(", ")}` : undefined);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <>
      <PageHeader
        title="Fiche de cotation"
        count={sheet?.students.length}
        description="Toutes les cotes du cours en un tableau. Cliquez une case pour la modifier (Entrée = valider et descendre)."
        actions={
          <>
            <GradeSyncStatus />
            <div className="w-full sm:w-72">
              <Select value={courseId || ""} onChange={(e) => setCourseId(e.target.value)}>
                {(courses || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setNewA(true)} disabled={!courseId}>
              Évaluation
            </Button>
            <Button size="sm" icon={<FileUp className="h-4 w-4" />} onClick={() => setImportOpen(true)} disabled={!sheet}>
              Importer Excel
            </Button>
            <Button size="sm" variant="primary" icon={<FileDown className="h-4 w-4" />} onClick={() => setExportOpen({ open: true })} disabled={!sheet}>
              Exporter la fiche
            </Button>
          </>
        }
      />
      {!courseId || (loading && !sheet) ? (
        <Loader label="Chargement de la fiche de cotation…" className="min-h-[40vh]" />
      ) : !sheet ? null : !sheet.students.length ? (
        <Card>
          <EmptyState title="Aucun étudiant inscrit" description="Inscrivez des étudiants au cours pour constituer la fiche." />
        </Card>
      ) : (
        <>
          {/* Pondération par type d'évaluation */}
          <WeightsCard sheet={sheet} included={included} onSaved={refetch} />

          {/* Colonnes de la fiche : cliquer pour inclure / exclure */}
          <div className="mb-4 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs font-medium text-muted">Dans la fiche</span>
              {sheet.assessments.map((a) => {
                const n = sheet.grades.filter((g) => g.assessment_id === a.id).length;
                const on = a.include_in_sheet;
                return (
                  <button
                    key={a.id}
                    onClick={() => toggleColumn(a.id, !on)}
                    title={on ? "Inclus dans la fiche — cliquer pour exclure" : "Exclu de la fiche — cliquer pour inclure"}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-xs transition",
                      on ? "border-line bg-surface hover:bg-hover" : "border-dashed border-line text-faint hover:text-muted"
                    )}
                  >
                    {on ? <Eye className="h-3.5 w-3.5 text-accent" /> : <EyeOff className="h-3.5 w-3.5" />}
                    {a.kind === "exam" ? (
                      <Laptop className="h-3.5 w-3.5 text-success-600" />
                    ) : a.grouping_id ? (
                      <Users2 className="h-3.5 w-3.5 text-accent" />
                    ) : (
                      <span className="h-2 w-2 rounded-full" style={{ background: a.category_color }} />
                    )}
                    <b>{a.short}</b>
                    <span className={cn(on ? "text-muted" : "line-through")}>{a.label}</span>/{Number(a.max_score)}
                    {a.exam_id && a.kind === "assessment" && <span className="text-success-600">· via test</span>}
                    <Badge tone={n === sheet.students.length ? "green" : n ? "amber" : "gray"}>
                      {n}/{sheet.students.length}
                    </Badge>
                  </button>
                );
              })}
            </div>
            {sheet.assessments.some((a) => a.kind === "exam") && (
              <p className="flex items-center gap-1.5 text-xs text-faint">
                <Laptop className="h-3.5 w-3.5" /> Colonnes « TL » : tests passés sur l&apos;app (meilleure note, lecture seule — la correction se fait dans{" "}
                <Link href="/dashboard/exams" className="text-accent hover:underline">
                  Examens & tests
                </Link>
                ).
              </p>
            )}
          </div>
          <DataTable
            id={`sheet-${courseId}`}
            data={rows}
            columns={columns}
            rowKey={(r) => r.id}
            exportName={`cotes-${sheet.course.code}`}
            searchPlaceholder="Nom, matricule…"
            defaultPageSize={100}
            quickFilters={included.slice(-3).map((a) => `a:${a.id}`)}
            toolbar={
              <Button size="sm" variant="outline" icon={<Mail className="h-4 w-4" />} onClick={() => sendEmails(sheet.students.map((s) => s.id))}>
                E-mail à tous
              </Button>
            }
            batchActions={(sel) => (
              <>
                <Button size="sm" variant="ghost" icon={<Mail className="h-4 w-4" />} onClick={() => sendEmails(sel.map((s) => s.id))}>
                  Envoyer par e-mail
                </Button>
                <Button size="sm" variant="ghost" icon={<FileDown className="h-4 w-4" />} onClick={() => setExportOpen({ open: true, students: sel.map((s) => s.id) })}>
                  Fiche (sélection)
                </Button>
              </>
            )}
          />
        </>
      )}
      {sheet && (
        <>
          <ExportModal open={exportOpen.open} onClose={() => setExportOpen({ open: false })} sheet={sheet} studentIds={exportOpen.students} />
          <ImportModal open={importOpen} onClose={() => setImportOpen(false)} sheet={sheet} onDone={refetch} />
        </>
      )}
      {courseId && <AssessmentModal open={newA} onClose={() => setNewA(false)} courseId={courseId} existing={assessmentsFull || []} onSaved={() => refetch()} />}
    </>
  );
}

/** Cellule de cote éditable (style tableur). */
function ScoreCell({
  row,
  col,
  value,
  max,
  pending,
  onSave,
}: {
  row: number;
  col: string;
  value: { score: number | null; is_absent: boolean } | undefined;
  max: number;
  pending?: boolean;
  onSave: (v: { score: number | null; is_absent: boolean }) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);
  const [tip, flash] = useBlockTip();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) {
      ref.current?.focus();
      ref.current?.select();
    }
  }, [editing]);

  const display = value ? (value.is_absent ? "ABS" : fmtScore(value.score)) : "";
  const start = () => {
    setText(value ? (value.is_absent ? "abs" : String(value.score ?? "")) : "");
    setBad(false);
    setEditing(true);
  };
  const commit = async (move: 0 | 1 | -1) => {
    const v = text.trim().toLowerCase().replace(",", ".");
    let next: { score: number | null; is_absent: boolean };
    if (!v) next = { score: null, is_absent: false };
    else if (["a", "abs", "absent"].includes(v)) next = { score: null, is_absent: true };
    else {
      const n = Number(v);
      if (Number.isNaN(n) || n < 0 || n > max) {
        setBad(true);
        flash(`Entre 0 et ${max}`);
        ref.current?.select();
        return;
      }
      next = { score: Math.round(n * 100) / 100, is_absent: false };
    }
    const same = (value?.is_absent ?? false) === next.is_absent && (value?.score ?? null) === next.score;
    setEditing(false);
    if (!same) await onSave(next);
    if (move) {
      const el = document.querySelector<HTMLElement>(`[data-cell="${row + move}:${col}"]`);
      el?.click();
    }
  };

  if (editing)
    return (
      <>
      <ScoreTip anchor={ref} message={tip} />
      <input
        ref={ref}
        value={text}
        inputMode="decimal"
        onChange={(e) => {
          // Frappe impossible au-delà du maxima : on bloque et on explique pourquoi
          const why = blockScoreTyping(e.target.value, max);
          if (why) return flash(why);
          setText(e.target.value);
          setBad(false);
        }}
        onBlur={() => commit(0)}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.preventDefault(), commit(e.shiftKey ? -1 : 1));
          if (e.key === "ArrowDown") (e.preventDefault(), commit(1));
          if (e.key === "ArrowUp") (e.preventDefault(), commit(-1));
          if (e.key === "Escape") (setEditing(false), setBad(false));
        }}
        className={cn(
          "h-8 w-20 rounded-md border bg-surface text-center text-sm tabular outline-none ring-4",
          bad ? "border-amber-500 ring-amber-500/20" : "border-brand-500 ring-brand-500/15"
        )}
      />
      </>
    );
  const p = value?.score != null ? (value.score / max) * 100 : null;
  return (
    <button
      data-cell={`${row}:${col}`}
      onClick={(e) => (e.stopPropagation(), start())}
      className={cn(
        "h-8 w-20 rounded-md text-sm tabular transition hover:bg-accent-soft hover:ring-1 hover:ring-brand-300",
        !value && "bg-amber-50/70 text-faint dark:bg-amber-500/5",
        value?.is_absent && "font-medium text-amber-600",
        p != null && cn("font-semibold", scoreTone(p))
      )}
      title={!value ? "Case vide — cliquer pour saisir" : pending ? "En attente d'envoi" : undefined}
    >
      <span className="relative">
        {display || "·"}
        {pending && <CloudUpload className="absolute -right-3.5 -top-1 h-3 w-3 text-faint" />}
      </span>
    </button>
  );
}

/** Cellule d'un test en ligne (lecture seule). */
function ReadOnlyCell({ value, max }: { value: { score: number | null; is_absent: boolean } | undefined; max: number }) {
  const p = value?.score != null ? (value.score / max) * 100 : null;
  return (
    <span className={cn("inline-block h-8 w-20 rounded-md text-center text-sm leading-8 tabular", !value ? "text-faint" : cn("font-semibold", scoreTone(p)))}>
      {value?.score != null ? fmtScore(value.score) : "—"}
    </span>
  );
}

export default function Page() {
  return (
    <Suspense>
      <SheetPage />
    </Suspense>
  );
}
