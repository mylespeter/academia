"use client";

import { use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "@/lib/navigation";
import { AlertTriangle, ArrowLeft, Camera, CheckCircle2, ChevronDown, Clock, MessageSquare, Save, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form";
import { Avatar, Badge, PageLoader } from "@/components/ui/feedback";
import { Modal } from "@/components/ui/overlay";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { AnswerView, QuestionAttachment, type AttemptPayload, type AttemptQuestion } from "@/components/exam/answer-view";
import { useQuery } from "@/hooks/use-query";
import { api, navStart } from "@/lib/client";
import { cn, fmtDateTime, fmtScore, fmtTime } from "@/lib/utils";

const EVENT_LABEL: Record<string, string> = {
  copy: "Copier",
  cut: "Couper",
  paste: "Coller",
  context_menu: "Clic droit",
  tab_switch: "Changement d'onglet",
  blur: "Fenêtre quittée",
  resize: "Redimensionnement",
  fullscreen_exit: "Sortie du plein écran",
  fullscreen_enter: "Plein écran activé",
  shortcut: "Raccourci bloqué",
  camera_denied: "Caméra refusée",
  camera_lost: "Caméra perdue",
  camera_on: "Caméra activée",
  devtools: "Outils développeur",
  print: "Impression",
  snapshot: "Capture caméra",
  start: "Début",
  resume: "Reprise",
  focus: "Retour sur la page",
};
const NOT_VIOLATION = ["snapshot", "start", "resume", "fullscreen_enter", "camera_on", "focus"];
const STATUS: Record<string, { label: string; tone: "blue" | "amber" | "green" | "gray" }> = {
  in_progress: { label: "En cours", tone: "blue" },
  submitted: { label: "Déposée", tone: "gray" },
  pending_review: { label: "À corriger", tone: "amber" },
  graded: { label: "Corrigée", tone: "green" },
};

type Mark = { points: string; feedback: string };
type QState = "correct" | "wrong" | "partial" | "todo" | "manual";

export default function AttemptReview({ params }: { params: Promise<{ id: string; attemptId: string }> }) {
  const { id, attemptId } = use(params);
  const toast = useToast();
  const router = useRouter();
  const { data: a, refetch } = useQuery<AttemptPayload>(`/api/attempts/${attemptId}`, { live: ["attempts"], when: (s) => !!s.ids?.includes(attemptId) });
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [zoom, setZoom] = useState<string | null>(null);
  const [side, setSide] = useState<"watch" | "camera">("watch");

  // Les valeurs serveur ne remplacent pas une saisie en cours
  useEffect(() => {
    if (!a || dirty) return;
    const n: Record<string, Mark> = {};
    for (const q of a.questions) n[q.id] = { points: q.manual_points != null ? String(q.manual_points) : "", feedback: q.feedback || "" };
    setMarks(n);
  }, [a, dirty]);

  const setMark = (qid: string, patch: Partial<Mark>) => {
    setDirty(true);
    setMarks((m) => ({ ...m, [qid]: { ...(m[qid] || { points: "", feedback: "" }), ...patch } }));
  };

  const stateOf = (q: AttemptQuestion): QState => {
    const manual = q.auto_points == null;
    const m = marks[q.id];
    if (manual) return m?.points !== "" && m?.points != null ? "manual" : q.manual_points != null ? "manual" : "todo";
    if (q.is_correct === true) return "correct";
    if ((q.points_awarded ?? 0) > 0) return "partial";
    return "wrong";
  };

  const live = useMemo(() => {
    if (!a) return null;
    let total = 0;
    for (const q of a.questions) {
      const m = marks[q.id];
      const typed = m && m.points !== "" ? Number(m.points.replace(",", ".")) : null;
      total += typed != null && !Number.isNaN(typed) ? typed : q.auto_points ?? 0;
    }
    return total;
  }, [a, marks]);

  if (!a)
    return (
      <PageLoader label="Chargement de la copie…" />
    );

  const snaps = (a.events || []).filter((e) => e.snapshot_url);
  const violations = (a.events || []).filter((e) => !NOT_VIOLATION.includes(e.type));
  const todo = a.questions.filter((q) => stateOf(q) === "todo").length;
  const status = STATUS[a.status] ?? STATUS.submitted;

  const save = async () => {
    setSaving(true);
    try {
      const answers = a.questions
        .filter((q) => marks[q.id] && (marks[q.id].points !== "" || marks[q.id].feedback || q.manual_points != null || q.feedback))
        .map((q) => ({
          question_id: q.id,
          manual_points: marks[q.id].points === "" ? null : Number(marks[q.id].points.replace(",", ".")),
          feedback: marks[q.id].feedback || null,
        }));
      const r = await api<{ score: number; max: number; pending: boolean }>(`/api/attempts/${attemptId}/grade`, { body: { answers } });
      toast.success(r.pending ? "Correction enregistrée (incomplète)" : "Copie corrigée", `${fmtScore(r.score)} / ${fmtScore(r.max)}`);
      setDirty(false);
      refetch();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const back = () => {
    navStart();
    router.push(`/dashboard/exams/${id}?tab=attempts`);
  };

  return (
    <>
      {/* En-tête compact */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <button onClick={back} className="grid h-9 w-9 place-items-center rounded-lg border border-line text-muted hover:bg-hover hover:text-fg" title="Retour aux copies">
          <ArrowLeft className="h-4 w-4" />
        </button>
        <Avatar name={a.student?.full_name} size={36} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-lg font-semibold">{a.student?.full_name}</h1>
            <Badge tone={status.tone}>{status.label}</Badge>
          </div>
          <p className="truncate text-sm text-muted">
            {a.title}
            {a.student?.matricule ? ` · ${a.student.matricule}` : ""} · commencé {fmtDateTime(a.started_at)}
          </p>
        </div>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        {/* Questions */}
        <div className="min-w-0">
          {a.status === "in_progress" && (
            <div className="mb-4 flex items-center gap-2 rounded-xl bg-accent-soft px-4 py-2.5 text-sm text-accent">
              <Clock className="h-4 w-4" /> Copie en cours de rédaction — elle se met à jour en direct.
            </div>
          )}
          <div className="card divide-y divide-line overflow-hidden">
            {a.questions.map((q, i) => (
              <QuestionRow
                key={q.id}
                q={q}
                index={i}
                state={stateOf(q)}
                mark={marks[q.id] || { points: "", feedback: "" }}
                onMark={(p) => setMark(q.id, p)}
                disabled={a.status === "in_progress"}
              />
            ))}
          </div>
        </div>

        {/* Panneau latéral collant */}
        <aside className="no-scrollbar space-y-4 xl:sticky xl:top-0 xl:max-h-[calc(100vh-7rem)] xl:overflow-y-auto">
          <div className="card p-5">
            <div className="flex items-end justify-between">
              <div>
                <div className="text-xs text-muted">Note</div>
                <div className="mt-0.5 text-3xl font-semibold tabular">
                  {live != null ? fmtScore(live) : "—"}
                  <span className="text-base font-normal text-muted"> / {fmtScore(a.max_score)}</span>
                </div>
              </div>
              {dirty && <span className="mb-1 text-xs text-amber-600 dark:text-amber-400">non enregistrée</span>}
            </div>
            <div className="mt-3 flex gap-4 text-xs text-muted">
              <span>
                Auto <b className="text-fg tabular">{fmtScore(a.auto_score)}</b>
              </span>
              <span>
                Manuel <b className="text-fg tabular">{fmtScore(a.manual_score)}</b>
              </span>
              {todo > 0 && <span className="ml-auto text-amber-600 dark:text-amber-400">{todo} à noter</span>}
            </div>

            {/* Navigation entre questions */}
            <div className="mt-4 flex flex-wrap gap-1.5">
              {a.questions.map((q, i) => {
                const st = stateOf(q);
                return (
                  <button
                    key={q.id}
                    onClick={() => document.getElementById(`q-${q.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
                    title={`Question ${i + 1}`}
                    className={cn(
                      "h-7 min-w-7 rounded-md px-1.5 text-xs font-semibold tabular transition hover:ring-2 hover:ring-brand-300",
                      st === "correct" && "bg-success-100 text-success-700 dark:bg-success-500/15 dark:text-success-400",
                      st === "wrong" && "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400",
                      st === "partial" && "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
                      st === "manual" && "bg-accent-soft text-accent",
                      st === "todo" && "border border-dashed border-amber-400 text-amber-600 dark:text-amber-400"
                    )}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>

            <Button variant="primary" className="mt-5 w-full" loading={saving} icon={<Save className="h-4 w-4" />} onClick={save} disabled={a.status === "in_progress"}>
              Enregistrer la correction
            </Button>

            <dl className="mt-4 space-y-1 border-t border-line pt-3 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Dépôt</dt>
                <dd className="tabular">{a.submitted_at ? fmtDateTime(a.submitted_at) : "—"}</dd>
              </div>
              {a.submit_reason && a.submit_reason !== "submit" && (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">Mode</dt>
                  <dd className="text-amber-600 dark:text-amber-400">{a.submit_reason === "timeout" ? "Auto · temps écoulé" : "Auto · infractions"}</dd>
                </div>
              )}
              {!!a.late_seconds && (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">Copie reçue</dt>
                  <dd className="font-medium text-red-600 dark:text-red-400">en retard de {Math.ceil(a.late_seconds / 60)} min</dd>
                </div>
              )}
              {a.ip && (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">IP</dt>
                  <dd className="truncate font-mono">{a.ip}</dd>
                </div>
              )}
            </dl>
          </div>

          <div className="card p-4">
            <Tabs
              variant="segmented"
              value={side}
              onChange={setSide}
              className="flex w-full [&>button]:flex-1 [&>button]:justify-center"
              items={[
                { value: "watch", label: "Surveillance", icon: <ShieldAlert />, count: violations.length },
                { value: "camera", label: "Caméra", icon: <Camera />, count: snaps.length },
              ]}
            />
            <div className="mt-4">
              {side === "watch" ? (
                violations.length ? (
                  <ol className="space-y-2.5">
                    {violations.map((e) => (
                      <li key={e.id} className="flex items-center gap-2.5 text-sm">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-red-500" />
                        <span className="flex-1 truncate">{EVENT_LABEL[e.type] ?? e.type}</span>
                        <span className="text-xs text-faint tabular">{fmtTime(e.created_at)}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="flex items-center gap-2 text-sm text-success-600 dark:text-success-400">
                    <CheckCircle2 className="h-4 w-4" /> Aucune infraction
                  </p>
                )
              ) : snaps.length ? (
                <div className="grid grid-cols-3 gap-1.5">
                  {snaps.map((s) => (
                    <button key={s.id} onClick={() => setZoom(s.snapshot_url)} className="group relative overflow-hidden rounded-md">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={s.snapshot_url!} alt="" className="aspect-[4/3] w-full object-cover transition group-hover:opacity-80" />
                      <span className="absolute inset-x-0 bottom-0 bg-black/50 px-1 text-[10px] text-white tabular">{fmtTime(s.created_at)}</span>
                    </button>
                  ))}
                </div>
              ) : (a.settings as { camera?: boolean })?.camera ? (
                <p className="flex items-center gap-2 text-sm text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="h-4 w-4" /> Caméra exigée, aucune capture reçue.
                </p>
              ) : (
                <p className="text-sm text-muted">Caméra non utilisée pour ce test.</p>
              )}
            </div>
          </div>

          <Link href={`/dashboard/exams/${id}?tab=attempts`} className="block text-center text-xs text-muted hover:text-fg">
            ← Toutes les copies
          </Link>
        </aside>
      </div>

      <Modal open={!!zoom} onClose={() => setZoom(null)} size="lg">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {zoom && <img src={zoom} alt="" className="w-full rounded-lg" />}
      </Modal>
    </>
  );
}

function QuestionRow({
  q,
  index,
  state,
  mark,
  onMark,
  disabled,
}: {
  q: AttemptQuestion;
  index: number;
  state: QState;
  mark: Mark;
  onMark: (p: Partial<Mark>) => void;
  disabled: boolean;
}) {
  const manual = q.auto_points == null;
  const [showComment, setShowComment] = useState(Boolean(mark.feedback));
  useEffect(() => {
    if (mark.feedback) setShowComment(true);
  }, [mark.feedback]);

  return (
    <section id={`q-${q.id}`} className="scroll-mt-4 p-5">
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "mt-0.5 grid h-6 min-w-6 shrink-0 place-items-center rounded-md px-1 text-xs font-semibold tabular",
            state === "correct" && "bg-success-100 text-success-700 dark:bg-success-500/15 dark:text-success-400",
            state === "wrong" && "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400",
            state === "partial" && "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
            state === "manual" && "bg-accent-soft text-accent",
            state === "todo" && "border border-dashed border-amber-400 text-amber-600 dark:text-amber-400"
          )}
        >
          {index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <p className="whitespace-pre-wrap text-[15px] font-medium leading-snug">{q.prompt}</p>
          <QuestionAttachment q={q} />
        </div>
        {/* Points : saisie directe dans l'en-tête */}
        <div className="flex shrink-0 items-center gap-1.5">
          <input
            inputMode="decimal"
            value={mark.points}
            disabled={disabled}
            placeholder={q.auto_points != null ? fmtScore(q.auto_points) : "—"}
            onChange={(e) => onMark({ points: e.target.value })}
            title={manual ? "Points attribués" : "Ajuster les points (laisser vide = note automatique)"}
            className={cn(
              "h-8 w-14 rounded-lg border bg-surface px-2 text-right text-sm font-semibold tabular outline-none placeholder:font-normal placeholder:text-faint focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 disabled:opacity-50",
              state === "todo" ? "border-amber-400" : "border-line"
            )}
          />
          <span className="text-sm text-muted tabular">/ {fmtScore(q.points)}</span>
        </div>
      </div>

      <div className="mt-3 pl-9">
        <AnswerView q={q} />
        <div className="mt-3 flex items-center gap-3 text-xs">
          <span className="text-faint">{manual ? "Correction manuelle" : "Correction automatique"}</span>
          <button
            onClick={() => setShowComment((v) => !v)}
            className={cn("inline-flex items-center gap-1 hover:text-fg", mark.feedback ? "text-accent" : "text-muted")}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            {mark.feedback ? "Commentaire" : "Ajouter un commentaire"}
            <ChevronDown className={cn("h-3 w-3 transition", showComment && "rotate-180")} />
          </button>
        </div>
        {showComment && (
          <Textarea
            value={mark.feedback}
            onChange={(e) => onMark({ feedback: e.target.value })}
            placeholder="Commentaire visible par l'étudiant…"
            className="mt-2 min-h-[64px]"
          />
        )}
      </div>
    </section>
  );
}
