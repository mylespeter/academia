"use client";

import { use, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "@/lib/navigation";
import {
  CalendarClock,
  CheckCheck,
  FileText,
  Link2,
  ListChecks,
  Plus,
  Radio,
  Save,
  Send,
  Settings2,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  XCircle,
} from "lucide-react";
import { Card, CardHeader, PageHeader } from "@/components/ui/layout";
import { Tabs, TabsLayout, useTabState } from "@/components/ui/tabs";
import { AntiCheatPanel, activeRules, type AntiCheat as AntiCheatSettings } from "@/components/exam/anti-cheat";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Switch, Textarea } from "@/components/ui/form";
import { Avatar, Badge, EmptyState, PageLoader, Loader } from "@/components/ui/feedback";
import { MenuItem, Popover, useConfirm } from "@/components/ui/overlay";
import { useToast } from "@/components/ui/toast";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { QuestionEditor, Q_TYPES, newQuestion, type QDraft, type QType } from "@/components/exam/question-editor";
import { DocList, UploadModal, type Doc } from "@/components/documents-panel";
import { EXAM_STATUS } from "@/components/exam/shared";
import { useQuery } from "@/hooks/use-query";
import { useAssessments, useCategories } from "@/hooks/use-data";
import { api, navStart } from "@/lib/client";
import { cn, fmtDateTime, fmtScore, relTime, toLocalInput } from "@/lib/utils";


type Exam = {
  id: string;
  course_id: string;
  course_code: string;
  course_name: string;
  title: string;
  description: string | null;
  instructions: string | null;
  status: "draft" | "published" | "closed";
  starts_at: string | null;
  ends_at: string | null;
  duration_minutes: number | null;
  max_attempts: number;
  shuffle_questions: boolean;
  shuffle_options: boolean;
  partial_credit: boolean;
  show_results: "immediate" | "after_close" | "never";
  show_correct_answers: boolean;
  settings: AntiCheatSettings;
  assessment_id: string | null;
  questions: (QDraft & { id: string })[];
  attachments: Doc[];
};

type AttemptRow = {
  id: string;
  attempt_no: number;
  status: string;
  started_at: string;
  submitted_at: string | null;
  deadline_at: string | null;
  score: number | null;
  max_score: number | null;
  violations: number;
  submit_reason: string | null;
  late_seconds?: number | null;
  student_id: string;
  full_name: string;
  matricule: string | null;
  avatar_url: string | null;
  answered: number;
  snapshots: number;
};

const ATTEMPT_STATUS: Record<string, { label: string; tone: "blue" | "amber" | "green" | "gray" }> = {
  in_progress: { label: "En cours", tone: "blue" },
  submitted: { label: "Déposée", tone: "gray" },
  pending_review: { label: "À corriger", tone: "amber" },
  graded: { label: "Corrigée", tone: "green" },
};

export default function ExamBuilder({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const { data: exam, refetch, mutate } = useQuery<Exam>(`/api/exams/${id}`, { live: ["exams"], when: (s) => !s.ids || s.ids.includes(id) });
  const [tab, setTab] = useTabState<"questions" | "settings" | "anticheat" | "documents" | "attempts">("questions", ["questions", "settings", "anticheat", "documents", "attempts"]);
  const [questions, setQuestions] = useState<QDraft[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (exam && !dirty) setQuestions(exam.questions.map((q) => ({ ...q, _key: q.id, points: Number(q.points) })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exam]);

  const total = useMemo(() => questions.reduce((s, q) => s + (Number(q.points) || 0), 0), [questions]);
  const update = (i: number, q: QDraft) => {
    setQuestions((x) => x.map((y, j) => (j === i ? q : y)));
    setDirty(true);
  };

  const saveQuestions = useCallback(async () => {
    setSaving(true);
    try {
      await api(`/api/exams/${id}/questions`, {
        method: "PUT",
        body: {
          questions: questions.map((q) => ({
            id: q.id,
            type: q.type,
            prompt: q.prompt,
            options: q.options.filter((o) => o.label.trim() || q.type === "true_false"),
            correct: q.correct,
            points: Number(q.points) || 0,
            explanation: q.explanation,
            required: q.required,
            attachment_path: q.attachment_path,
            attachment_name: q.attachment_name,
          })),
        },
      });
      setDirty(false);
      toast.success("Questions enregistrées", `${questions.length} question(s) · ${fmtScore(total)} pts`);
      refetch();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }, [id, questions, total, toast, refetch]);

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (dirty) saveQuestions();
      }
    };
    const leave = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("keydown", f);
    window.addEventListener("beforeunload", leave);
    return () => {
      window.removeEventListener("keydown", f);
      window.removeEventListener("beforeunload", leave);
    };
  }, [dirty, saveQuestions]);

  const patch = async (body: Partial<Exam> & Record<string, unknown>, msg = "Paramètres enregistrés") => {
    try {
      await api(`/api/exams/${id}`, { method: "PATCH", body });
      mutate((e) => (e ? ({ ...e, ...body } as Exam) : e));
      toast.success(msg);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  if (!exam) return <PageLoader label="Chargement du test…" />;

  return (
    <>
      <PageHeader
        title={exam.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{exam.course_code}</span> {exam.course_name}
            <Badge tone={EXAM_STATUS[exam.status].tone} dot>
              {EXAM_STATUS[exam.status].label}
            </Badge>
            <Badge>{questions.length} question(s)</Badge>
            <Badge tone="blue">{fmtScore(total)} pts</Badge>
            {exam.duration_minutes && <Badge tone="purple">{exam.duration_minutes} min</Badge>}
            <button onClick={() => setTab("anticheat")}>
              <Badge tone={activeRules(exam.settings || {}) ? "green" : "gray"}>
                <ShieldCheck className="h-3 w-3" /> Anti-triche : {activeRules(exam.settings || {}) ? `${activeRules(exam.settings || {})} règle(s)` : "désactivé"}
              </Badge>
            </button>
          </span>
        }
        actions={
          <>
            {exam.status === "draft" && (
              <Button
                size="sm"
                variant="success"
                icon={<Send className="h-4 w-4" />}
                onClick={async () => {
                  if (dirty) await saveQuestions();
                  if (!questions.length) return toast.warning("Ajoutez au moins une question");
                  if (await confirm({ title: "Publier ce test ?", message: "Les étudiants inscrits au cours seront notifiés et pourront le passer selon la période définie.", confirmLabel: "Publier" }))
                    patch({ status: "published" }, "Test publié");
                }}
              >
                Publier
              </Button>
            )}
            {exam.status === "published" && (
              <Button size="sm" icon={<XCircle className="h-4 w-4" />} onClick={() => patch({ status: "closed" }, "Test fermé")}>
                Fermer
              </Button>
            )}
            {exam.status === "closed" && (
              <Button size="sm" onClick={() => patch({ status: "published" }, "Test rouvert")}>
                Rouvrir
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              icon={<Trash2 className="h-4 w-4" />}
              onClick={async () => {
                if (await confirm({ title: "Supprimer ce test ?", message: "Toutes les copies et réponses seront supprimées.", danger: true, confirmLabel: "Supprimer" })) {
                  await api(`/api/exams/${id}`, { method: "DELETE" });
                  router.push("/dashboard/exams");
                }
              }}
            />
          </>
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        className="mb-6"
        items={[
          { value: "questions", label: "Questions", icon: <ListChecks />, count: questions.length },
          { value: "settings", label: "Paramètres", icon: <Settings2 /> },
          { value: "anticheat", label: "Anti-triche", icon: <ShieldCheck />, count: activeRules(exam.settings || {}) },
          { value: "documents", label: "Documents", icon: <FileText />, count: exam.attachments.length },
          { value: "attempts", label: "Copies & résultats", icon: <Users /> },
        ]}
      />

      {tab === "questions" && (
        <div className="mx-auto max-w-4xl space-y-4">
          {questions.map((q, i) => (
            <QuestionEditor
              key={q._key}
              q={q}
              index={i}
              total={questions.length}
              onChange={(nq) => update(i, nq)}
              onRemove={() => (setQuestions((x) => x.filter((_, j) => j !== i)), setDirty(true))}
              onMove={(d) => {
                setQuestions((x) => {
                  const a = [...x];
                  [a[i], a[i + d]] = [a[i + d], a[i]];
                  return a;
                });
                setDirty(true);
              }}
              onDuplicate={() => {
                setQuestions((x) => {
                  const a = [...x];
                  a.splice(i + 1, 0, { ...q, id: undefined, _key: Math.random().toString(36).slice(2) });
                  return a;
                });
                setDirty(true);
              }}
            />
          ))}
          {!questions.length && (
            <Card>
              <EmptyState icon={<Plus className="h-5 w-5" />} title="Aucune question" description="Ajoutez des questions à choix, des questions ouvertes ou un dépôt de fichier." />
            </Card>
          )}
          <div className="sticky bottom-4 z-10 flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface/95 p-3 backdrop-blur">
            <Popover
              width={280}
              trigger={({ toggle }) => (
                <Button variant="outline" icon={<Plus className="h-4 w-4" />} onClick={toggle}>
                  Ajouter une question
                </Button>
              )}
            >
              {(close) =>
                Q_TYPES.map((t) => (
                  <MenuItem
                    key={t.type}
                    icon={t.icon}
                    onClick={() => {
                      setQuestions((x) => [...x, newQuestion(t.type as QType)]);
                      setDirty(true);
                      close();
                      setTimeout(() => { const el = document.getElementById("app-scroll"); el?.scrollTo({ top: el.scrollHeight, behavior: "smooth" }); }, 50);
                    }}
                  >
                    {t.label}
                  </MenuItem>
                ))
              }
            </Popover>
            <span className="text-sm text-muted">
              Total : <b className="text-fg">{fmtScore(total)} pts</b> {dirty && <span className="ml-2 text-amber-600">· modifications non enregistrées</span>}
            </span>
            <Button variant="primary" loading={saving} disabled={!dirty} icon={<Save className="h-4 w-4" />} onClick={saveQuestions}>
              Enregistrer <span className="text-xs opacity-60">Ctrl+S</span>
            </Button>
          </div>
        </div>
      )}

      {tab === "settings" && <SettingsTab exam={exam} onSave={patch} total={total} />}
      {tab === "anticheat" && <AntiCheatTab exam={exam} onSave={patch} />}
      {tab === "documents" && <DocumentsTab exam={exam} refetch={refetch} />}
      {tab === "attempts" && <AttemptsTab examId={id} />}
    </>
  );
}

/* ═══════════════ Paramètres (onglets verticaux) ═══════════════ */
function SettingsTab({ exam, onSave, total }: { exam: Exam; onSave: (b: Record<string, unknown>, msg?: string) => Promise<void>; total: number }) {
  const toast = useToast();
  const [section, setSection] = useState<"info" | "schedule" | "grading" | "link">("info");
  const [f, setF] = useState({
    title: exam.title,
    description: exam.description || "",
    instructions: exam.instructions || "",
    starts_at: toLocalInput(exam.starts_at),
    ends_at: toLocalInput(exam.ends_at),
    duration_minutes: exam.duration_minutes?.toString() || "",
    max_attempts: exam.max_attempts,
    shuffle_questions: exam.shuffle_questions,
    shuffle_options: exam.shuffle_options,
    partial_credit: exam.partial_credit,
    show_results: exam.show_results,
    show_correct_answers: exam.show_correct_answers,
  });
  const { data: assessments, refetch: refetchA } = useAssessments(exam.course_id);
  const { data: cats } = useCategories();
  const [link, setLink] = useState<{ mode: "existing" | "new"; assessment_id: string; category_id: string; max_score: number }>({
    mode: "existing",
    assessment_id: exam.assessment_id || "",
    category_id: "",
    max_score: 10,
  });

  const save = () =>
    onSave({
      title: f.title,
      description: f.description || null,
      instructions: f.instructions || null,
      starts_at: f.starts_at ? new Date(f.starts_at).toISOString() : null,
      ends_at: f.ends_at ? new Date(f.ends_at).toISOString() : null,
      duration_minutes: f.duration_minutes ? Number(f.duration_minutes) : null,
      max_attempts: Number(f.max_attempts) || 1,
      shuffle_questions: f.shuffle_questions,
      shuffle_options: f.shuffle_options,
      partial_credit: f.partial_credit,
      show_results: f.show_results,
      show_correct_answers: f.show_correct_answers,
    });

  const sync = async () => {
    try {
      const body = link.mode === "existing" ? { assessment_id: link.assessment_id } : { create: { category_id: link.category_id || cats?.[0]?.id, max_score: link.max_score } };
      const r = await api<{ synced: number }>(`/api/exams/${exam.id}/sync`, { body });
      toast.success("Test lié aux cotes", `${r.synced} cote(s) reportée(s)`);
      refetchA();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const footer = (
    <div className="flex justify-end border-t border-line px-5 py-3">
      <Button variant="primary" icon={<Save className="h-4 w-4" />} onClick={save}>
        Enregistrer
      </Button>
    </div>
  );

  return (
    <TabsLayout
      nav={
        <Tabs
          variant="vertical"
          value={section}
          onChange={setSection}
          items={[
            { value: "info", label: "Informations", icon: <FileText />, description: "Titre, description, consignes" },
            { value: "schedule", label: "Planification", icon: <CalendarClock />, description: "Ouverture, durée, tentatives" },
            { value: "grading", label: "Correction", icon: <CheckCheck />, description: "Mélange, points, résultats" },
            { value: "link", label: "Lien avec les cotes", icon: <Link2 />, description: "Report automatique de la note" },
          ]}
        />
      }
    >
      {section === "info" && (
        <Card>
          <CardHeader title="Informations" />
          <div className="space-y-4 p-5">
            <Field label="Titre">
              <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
            </Field>
            <Field label="Description">
              <Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className="min-h-[60px]" />
            </Field>
            <Field label="Consignes (affichées avant de commencer)">
              <Textarea value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} />
            </Field>
          </div>
          {footer}
        </Card>
      )}
      {section === "schedule" && (
        <Card>
          <CardHeader title="Planification & chronométrage" />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Ouverture" hint="vide = dès la publication">
              <Input type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} />
            </Field>
            <Field label="Fermeture" hint="vide = sans limite">
              <Input type="datetime-local" value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} />
            </Field>
            <Field label="Durée (minutes)" hint="chronomètre par étudiant ; vide = libre">
              <Input type="number" min={1} value={f.duration_minutes} onChange={(e) => setF({ ...f, duration_minutes: e.target.value })} />
            </Field>
            <Field label="Tentatives autorisées">
              <Input type="number" min={1} max={50} value={f.max_attempts} onChange={(e) => setF({ ...f, max_attempts: Number(e.target.value) })} />
            </Field>
          </div>
          {footer}
        </Card>
      )}
      {section === "grading" && (
        <Card>
          <CardHeader title="Correction & résultats" />
          <div className="space-y-2 p-5">
            <Switch checked={f.shuffle_questions} onChange={(v) => setF({ ...f, shuffle_questions: v })} label="Mélanger l'ordre des questions" />
            <Switch checked={f.shuffle_options} onChange={(v) => setF({ ...f, shuffle_options: v })} label="Mélanger l'ordre des options" />
            <Switch checked={f.partial_credit} onChange={(v) => setF({ ...f, partial_credit: v })} label="Points partiels (choix multiples)" description="Bonnes cases − mauvaises cases, au prorata" />
            <Field label="Affichage de la note à l'étudiant" className="pt-2">
              <Select value={f.show_results} onChange={(e) => setF({ ...f, show_results: e.target.value as Exam["show_results"] })}>
                <option value="immediate">Immédiatement après le dépôt</option>
                <option value="after_close">Après la fermeture du test</option>
                <option value="never">Jamais (uniquement via les cotes)</option>
              </Select>
            </Field>
            <Switch checked={f.show_correct_answers} onChange={(v) => setF({ ...f, show_correct_answers: v })} label="Montrer les bonnes réponses" description="En même temps que la note" />
          </div>
          {footer}
        </Card>
      )}
      {section === "link" && (
        <Card>
          <CardHeader title="Lien avec les cotes" description="La meilleure note de chaque étudiant est reportée automatiquement (convertie au maxima)" />
          <div className="space-y-3 p-5">
            <Tabs
              variant="segmented"
              value={link.mode}
              onChange={(v) => setLink({ ...link, mode: v })}
              items={[
                { value: "existing", label: "Évaluation existante" },
                { value: "new", label: "Créer une évaluation" },
              ]}
            />
            {link.mode === "existing" ? (
              <Select value={link.assessment_id} onChange={(e) => setLink({ ...link, assessment_id: e.target.value })}>
                <option value="">— Aucune —</option>
                {(assessments || []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label} (/{a.max_score})
                  </option>
                ))}
              </Select>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select value={link.category_id} onChange={(e) => setLink({ ...link, category_id: e.target.value })}>
                  {(cats || []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
                <Input type="number" value={link.max_score} onChange={(e) => setLink({ ...link, max_score: Number(e.target.value) })} placeholder="Maxima" />
              </div>
            )}
            <p className="text-xs text-muted">Barème du test : {fmtScore(total)} pts</p>
          </div>
          <div className="flex justify-end border-t border-line px-5 py-3">
            <Button variant="primary" onClick={sync} disabled={link.mode === "existing" && !link.assessment_id}>
              Lier et synchroniser les cotes
            </Button>
          </div>
        </Card>
      )}
    </TabsLayout>
  );
}

/* ═══════════════ Anti-triche (onglet dédié) ═══════════════ */
function AntiCheatTab({ exam, onSave }: { exam: Exam; onSave: (b: Record<string, unknown>, msg?: string) => Promise<void> }) {
  const [ac, setAc] = useState<AntiCheatSettings>({ camera_interval_sec: 60, max_violations: 0, ...exam.settings });
  const n = activeRules(ac);
  return (
    <Card className="max-w-4xl">
      <CardHeader
        icon={<ShieldCheck />}
        title="Anti-triche"
        description={n ? `${n} règle(s) active(s) pour ce test` : "Aucune surveillance pour ce test"}
        action={n ? <Badge tone="green">Actif</Badge> : <Badge>Désactivé</Badge>}
      />
      <div className="p-5">
        <AntiCheatPanel value={ac} onChange={setAc} />
      </div>
      <div className="flex justify-end border-t border-line px-5 py-3">
        <Button variant="primary" icon={<Save className="h-4 w-4" />} onClick={() => onSave({ settings: ac }, "Anti-triche enregistré")}>
          Enregistrer l&apos;anti-triche
        </Button>
      </div>
    </Card>
  );
}

/* ═══════════════ Documents de l'examen ═══════════════ */
function DocumentsTab({ exam, refetch }: { exam: Exam; refetch: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <CardHeader
        title="Documents joints à l'examen"
        description="Sujets, annexes, données… accessibles aux étudiants pendant le test"
        action={
          <Button size="sm" variant="primary" icon={<Upload className="h-4 w-4" />} onClick={() => setOpen(true)}>
            Ajouter
          </Button>
        }
      />
      <div className="px-5 pb-3">
        <DocList docs={exam.attachments} canDelete={() => true} onChanged={refetch} />
      </div>
      <UploadModal open={open} onClose={() => setOpen(false)} onDone={refetch} examId={exam.id} />
    </Card>
  );
}

/* ═══════════════ Copies (temps réel) ═══════════════ */
function AttemptsTab({ examId }: { examId: string }) {
  const router = useRouter();
  const { data, loading } = useQuery<{ attempts: AttemptRow[]; not_started: { student_id: string; full_name: string; matricule: string | null; avatar_url: string | null }[] }>(
    `/api/exams/${examId}/attempts`,
    { live: ["attempts"], when: (s) => s.exam_id === examId, poll: 20000 }
  );
  const attempts = data?.attempts;
  const live = (attempts || []).filter((a) => a.status === "in_progress").length;

  const columns: Column<AttemptRow>[] = [
    {
      id: "student",
      header: "Étudiant",
      hideable: false,
      minWidth: 220,
      accessor: (a) => a.full_name,
      cell: (a) => (
        <div className="flex items-center gap-2.5">
          <Avatar name={a.full_name} src={a.avatar_url} size={30} />
          <div>
            <div className="font-medium">{a.full_name}</div>
            <div className="font-mono text-[11px] text-muted">{a.matricule}</div>
          </div>
        </div>
      ),
    },
    {
      id: "status",
      header: "Statut",
      accessor: (a) => ATTEMPT_STATUS[a.status]?.label,
      filter: "select",
      cell: (a) => (
        <Badge tone={ATTEMPT_STATUS[a.status]?.tone ?? "gray"} dot>
          {a.status === "in_progress" && <Radio className="h-3 w-3 animate-pulse" />}
          {ATTEMPT_STATUS[a.status]?.label}
        </Badge>
      ),
    },
    { id: "attempt", header: "Tentative", accessor: (a) => a.attempt_no, filter: "number", align: "right", hidden: true },
    { id: "answered", header: "Réponses", accessor: (a) => a.answered, filter: "number", align: "right" },
    {
      id: "score",
      header: "Note",
      accessor: (a) => (a.score != null && a.max_score ? (a.score / a.max_score) * 100 : null),
      filter: "number",
      align: "right",
      cell: (a) => (a.score != null ? <b className="tabular">{fmtScore(a.score)} / {fmtScore(a.max_score)}</b> : <span className="text-faint">—</span>),
      exportValue: (a) => (a.score != null ? `${a.score}/${a.max_score}` : ""),
    },
    {
      id: "violations",
      header: "Infractions",
      accessor: (a) => a.violations,
      filter: "number",
      align: "right",
      cell: (a) => (a.violations ? <Badge tone="red">{a.violations}</Badge> : <span className="text-faint">0</span>),
    },
    { id: "snapshots", header: "Captures", accessor: (a) => a.snapshots, filter: "number", align: "right", hidden: true },
    { id: "started", header: "Début", accessor: (a) => a.started_at, filter: "date", cell: (a) => <span className="text-[13px]">{fmtDateTime(a.started_at)}</span> },
    {
      id: "submitted",
      header: "Dépôt",
      accessor: (a) => a.submitted_at,
      filter: "date",
      cell: (a) =>
        a.submitted_at ? (
          <span className="text-[13px]">
            {relTime(a.submitted_at)} {a.submit_reason && a.submit_reason !== "submit" && <Badge tone="amber">{a.submit_reason === "timeout" ? "temps écoulé" : "infractions"}</Badge>}{" "}
            {!!a.late_seconds && <Badge tone="red">retard {Math.ceil(a.late_seconds / 60)} min</Badge>}
          </span>
        ) : (
          <span className="text-faint">—</span>
        ),
    },
  ];

  if (loading && !data) return <Loader label="Chargement des copies…" />;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-4">
        {[
          { l: "En cours", v: live, c: "text-brand-600" },
          { l: "À corriger", v: (attempts || []).filter((a) => a.status === "pending_review").length, c: "text-amber-600" },
          { l: "Corrigées", v: (attempts || []).filter((a) => a.status === "graded").length, c: "text-success-600" },
          { l: "Pas commencé", v: data?.not_started.length ?? 0, c: "text-muted" },
        ].map((x) => (
          <div key={x.l} className="card p-4">
            <div className="text-xs text-muted">{x.l}</div>
            <div className={cn("mt-1 text-2xl font-semibold tabular", x.c)}>{x.v}</div>
          </div>
        ))}
      </div>
      <DataTable
        id={`attempts-${examId}`}
        data={attempts}
        columns={columns}
        rowKey={(a) => a.id}
        quickFilters={["status"]}
        exportName="copies"
        onRowClick={(a) => {
          navStart();
          router.push(`/dashboard/exams/${examId}/attempts/${a.id}`);
        }}
        rowActions={(a) => (
          <Link href={`/dashboard/exams/${examId}/attempts/${a.id}`}>
            <Button size="xs" variant={a.status === "pending_review" ? "primary" : "outline"}>
              {a.status === "pending_review" ? "Corriger" : "Voir"}
            </Button>
          </Link>
        )}
      />
      {!!data?.not_started.length && (
        <Card>
          <CardHeader title="N'ont pas encore commencé" description={`${data.not_started.length} étudiant(s)`} />
          <div className="flex flex-wrap gap-2 p-5">
            {data.not_started.map((s) => (
              <span key={s.student_id} className="inline-flex items-center gap-2 rounded-full border border-line py-1 pl-1 pr-3 text-sm">
                <Avatar name={s.full_name} src={s.avatar_url} size={22} /> {s.full_name}
              </span>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
