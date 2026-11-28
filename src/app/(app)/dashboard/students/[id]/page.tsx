"use client";

import { use, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  AtSign,
  BarChart3,
  BookOpen,
  CalendarClock,
  ClipboardList,
  ExternalLink,
  GraduationCap,
  Hash,
  History,
  LayoutDashboard,
  ListChecks,
  Pencil,
  Phone,
  ShieldAlert,
  UserX,
} from "lucide-react";
import { Card } from "@/components/ui/layout";
import { Tabs, useTabState } from "@/components/ui/tabs";
import { Avatar, Badge, EmptyState, OnlineBadge, Progress, PageLoader } from "@/components/ui/feedback";
import { BarChart } from "@/components/ui/charts";
import { Button } from "@/components/ui/button";
import { useIsOnline } from "@/components/realtime-provider";
import { useUser } from "@/components/shell/app-shell";
import { useQuery } from "@/hooks/use-query";
import { cn, fmtDate, fmtDateTime, fmtScore, relTime, scoreTone } from "@/lib/utils";

type A = {
  id: string;
  course_id: string;
  label: string;
  short: string;
  category_name: string;
  category_color: string;
  max_score: number;
  weight: number;
  held_on: string | null;
  is_published: boolean;
  score: number | null;
  is_absent: boolean | null;
  source: string | null;
  updated_at: string | null;
  comment: string | null;
};
type T = {
  id: string;
  exam_id: string;
  title: string;
  course_id: string;
  course_code: string;
  attempt_no: number;
  status: string;
  score: number | null;
  max_score: number | null;
  started_at: string;
  submitted_at: string | null;
  submit_reason: string | null;
  violations: number;
};
type C = {
  id: string;
  code: string;
  name: string;
  color: string;
  academic_year: string | null;
  semester: string | null;
  teachers: string;
  enrolled_at: string;
  assessments: A[];
  attempts: T[];
  total: number;
  max: number;
  pct: number | null;
  weighted_pct: number | null;
  missing: number;
  absences: number;
};
type H = {
  id: number;
  label: string;
  course_code: string;
  max_score: number;
  old_score: number | null;
  new_score: number | null;
  old_absent: boolean | null;
  new_absent: boolean | null;
  action: "create" | "update" | "delete";
  source: string | null;
  changed_at: string;
  changed_by_name: string;
};
type Profile = {
  student: {
    id: string;
    full_name: string;
    first_name: string;
    middle_name: string;
    last_name: string;
    matricule: string | null;
    username: string;
    email: string | null;
    phone: string | null;
    promotion: string | null;
    department: string | null;
    gender: string | null;
    birth_date: string | null;
    is_active: boolean;
    avatar_url: string | null;
    last_seen_at: string | null;
    last_login_at: string | null;
    created_at: string;
  };
  scope: "all" | "teacher";
  courses: C[];
  attempts: T[];
  history: H[];
  forms: { id: string; title: string; submitted_at: string }[];
  activity: { id: number; action: string; entity: string | null; created_at: string }[];
};

const STATUS: Record<string, { label: string; tone: "blue" | "amber" | "green" | "gray" }> = {
  in_progress: { label: "En cours", tone: "blue" },
  submitted: { label: "Déposée", tone: "gray" },
  pending_review: { label: "À corriger", tone: "amber" },
  graded: { label: "Corrigée", tone: "green" },
};
type Tab = "overview" | "grades" | "tests" | "history" | "forms" | "activity";

export default function StudentProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const me = useUser();
  const isOnline = useIsOnline();
  const { data, error } = useQuery<Profile>(`/api/students/${id}`, {
    live: ["grades", "assessments", "attempts", "users", "courses"],
    when: (s) => !s.user_ids || s.user_ids.includes(id) || s.scope === "assessments" || s.scope === "courses",
  });
  const [tab, setTab] = useTabState<Tab>("overview", ["overview", "grades", "tests", "history", "forms", "activity"]);
  const [courseFilter, setCourseFilter] = useState<string>("all");

  const kpi = useMemo(() => {
    if (!data) return null;
    const pcts = data.courses.map((c) => c.pct).filter((x): x is number => x != null);
    return {
      avg: pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length : null,
      courses: data.courses.length,
      tests: data.attempts.filter((t) => t.status !== "in_progress").length,
      absences: data.courses.reduce((a, c) => a + c.absences, 0),
      missing: data.courses.reduce((a, c) => a + c.missing, 0),
    };
  }, [data]);

  if (error)
    return (
      <Card>
        <EmptyState
          icon={<UserX className="h-5 w-5" />}
          title="Fiche inaccessible"
          description={error}
          action={
            <Link href="/dashboard/students">
              <Button size="sm">Retour à la liste</Button>
            </Link>
          }
        />
      </Card>
    );
  if (!data || !kpi)
    return (
      <PageLoader label="Chargement de la fiche étudiant…" />
    );

  const s = data.student;
  const isAdmin = data.scope === "all";
  const online = isOnline(s.id, s.last_seen_at);
  const visibleCourses = courseFilter === "all" ? data.courses : data.courses.filter((c) => c.id === courseFilter);

  return (
    <>
      <div className="mb-5 flex items-center gap-2 text-sm">
        <Link href="/dashboard/students" className="inline-flex items-center gap-1.5 text-muted hover:text-fg">
          <ArrowLeft className="h-4 w-4" /> Étudiants
        </Link>
        {!isAdmin && <span className="ml-auto text-xs text-faint">Vous voyez uniquement les données de vos cours.</span>}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        {/* ── Identité (fixe au défilement) ── */}
        <Card className="p-6 lg:sticky lg:top-6">
          <div className="flex flex-col items-center text-center">
            <Avatar name={s.full_name} src={s.avatar_url} size={88} online={online} />
            <h1 className="mt-4 text-lg font-semibold leading-tight">{s.full_name}</h1>
            <p className="text-sm text-muted">@{s.username}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              {s.promotion && <Badge tone="blue">{s.promotion}</Badge>}
              {!s.is_active && <Badge tone="red">Compte désactivé</Badge>}
            </div>
            <div className="mt-3">
              <OnlineBadge online={online} lastSeen={s.last_seen_at} />
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line">
            <Mini label="Moyenne" value={kpi.avg != null ? `${fmtScore(kpi.avg, 1)} %` : "—"} tone={scoreTone(kpi.avg)} />
            <Mini label="Cours" value={String(kpi.courses)} />
            <Mini label="Tests passés" value={String(kpi.tests)} />
            <Mini label="Absences" value={String(kpi.absences)} tone={kpi.absences ? "text-amber-600" : undefined} />
          </div>

          <dl className="mt-6 space-y-3 text-sm">
            <Info icon={<Hash />} label="Matricule" value={s.matricule ? <span className="font-mono">{s.matricule}</span> : null} />
            <Info icon={<AtSign />} label="E-mail" value={s.email ? <a href={`mailto:${s.email}`} className="text-accent hover:underline">{s.email}</a> : null} />
            <Info icon={<Phone />} label="Téléphone" value={s.phone} />
            {isAdmin && <Info icon={<GraduationCap />} label="Département" value={s.department} />}
            <Info icon={<CalendarClock />} label="Dernière connexion" value={s.last_login_at ? relTime(s.last_login_at) : "Jamais"} />
            {isAdmin && <Info icon={<CalendarClock />} label="Compte créé" value={fmtDate(s.created_at)} />}
          </dl>

          {me.role === "admin" && (
            <Link href={`/dashboard/users?focus=${s.id}`} className="mt-6 block">
              <Button variant="outline" className="w-full" icon={<Pencil className="h-4 w-4" />}>
                Modifier le compte
              </Button>
            </Link>
          )}
        </Card>

        {/* ── Contenu ── */}
        <div className="min-w-0">
          <Tabs
            value={tab}
            onChange={setTab}
            className="mb-5"
            items={[
              { value: "overview", label: "Vue d'ensemble", icon: <LayoutDashboard /> },
              { value: "grades", label: "Cotes", icon: <BarChart3 />, count: data.courses.reduce((a, c) => a + c.assessments.filter((x) => x.score != null || x.is_absent).length, 0) },
              { value: "tests", label: "Tests & examens", icon: <ListChecks />, count: data.attempts.length },
              { value: "history", label: "Historique", icon: <History />, count: data.history.length },
              ...(isAdmin
                ? [
                    { value: "forms" as Tab, label: "Formulaires", icon: <ClipboardList />, count: data.forms.length },
                    { value: "activity" as Tab, label: "Activité", icon: <Activity /> },
                  ]
                : []),
            ]}
          />

          {tab === "overview" && (
            <div className="space-y-6">
              {data.courses.length ? (
                <>
                  <Card className="p-5">
                    <div className="mb-3 flex items-baseline justify-between">
                      <h2 className="text-sm font-semibold">Résultats par cours</h2>
                      <span className="text-xs text-muted">% des points obtenus</span>
                    </div>
                    <BarChart tone="blue" height={180} format={(v) => `${fmtScore(v, 1)} %`} data={data.courses.map((c) => ({ label: c.code, value: c.pct ?? 0, hint: c.name }))} />
                  </Card>
                  <Card className="divide-y divide-line overflow-hidden">
                    {data.courses.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => (setCourseFilter(c.id), setTab("grades"))}
                        className="flex w-full items-center gap-4 px-5 py-4 text-left hover:bg-subtle"
                      >
                        <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: c.color }} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium">
                            {c.code} — {c.name}
                          </div>
                          <div className="truncate text-xs text-muted">
                            {c.assessments.length - c.missing - c.absences} cote(s) · {c.missing} manquante(s)
                            {c.absences ? ` · ${c.absences} absence(s)` : ""} · {c.attempts.length} test(s)
                            {c.teachers ? ` · ${c.teachers}` : ""}
                          </div>
                        </div>
                        <div className="hidden w-40 sm:block">
                          <Progress value={c.pct ?? 0} tone={c.pct == null ? "blue" : c.pct >= 50 ? "green" : "red"} />
                        </div>
                        <div className="w-24 text-right">
                          <b className={cn("tabular", scoreTone(c.pct))}>{c.pct != null ? `${fmtScore(c.pct, 1)} %` : "—"}</b>
                          <div className="text-xs text-muted tabular">
                            {fmtScore(c.total)} / {fmtScore(c.max)}
                          </div>
                        </div>
                      </button>
                    ))}
                  </Card>
                </>
              ) : (
                <Card>
                  <EmptyState icon={<BookOpen className="h-5 w-5" />} title="Aucun cours" description={isAdmin ? "Cet étudiant n'est inscrit à aucun cours." : "Cet étudiant n'est inscrit à aucun de vos cours."} />
                </Card>
              )}
            </div>
          )}

          {tab === "grades" && (
            <div className="space-y-4">
              {data.courses.length > 1 && (
                <Tabs
                  variant="pills"
                  value={courseFilter}
                  onChange={setCourseFilter}
                  items={[{ value: "all", label: "Tous les cours" }, ...data.courses.map((c) => ({ value: c.id, label: c.code }))]}
                />
              )}
              {visibleCourses.map((c) => (
                <Card key={c.id} className="overflow-hidden">
                  <div className="flex items-center gap-3 border-b border-line px-5 py-3">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">
                        {c.code} — {c.name}
                      </div>
                      {c.teachers && <div className="truncate text-xs text-muted">{c.teachers}</div>}
                    </div>
                    <b className={cn("tabular", scoreTone(c.pct))}>{c.pct != null ? `${fmtScore(c.pct, 1)} %` : "—"}</b>
                  </div>
                  {c.assessments.length ? (
                    <table className="w-full text-sm">
                      <tbody className="divide-y divide-line">
                        {c.assessments.map((a) => {
                          const p = a.score != null ? (Number(a.score) / Number(a.max_score)) * 100 : null;
                          return (
                            <tr key={a.id} className="hover:bg-subtle">
                              <td className="px-3 py-2.5 sm:px-5">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: a.category_color }} />
                                  <span className="min-w-0 break-words font-medium">{a.label}</span>
                                  {!a.is_published && <Badge>non publiée</Badge>}
                                  {a.source === "exam" && <Badge tone="green">test en ligne</Badge>}
                                </div>
                                {a.comment && <div className="mt-0.5 pl-4 text-xs text-muted">{a.comment}</div>}
                              </td>
                              <td className="hidden px-3 py-2.5 text-xs text-muted sm:table-cell">{a.held_on ? fmtDate(a.held_on) : ""}</td>
                              <td className="w-24 px-3 py-2.5 sm:w-36 sm:px-5 text-right">
                                {a.is_absent ? (
                                  <Badge tone="amber">Absent</Badge>
                                ) : a.score != null ? (
                                  <span className="tabular">
                                    <b className={scoreTone(p)}>{fmtScore(a.score)}</b>
                                    <span className="text-muted"> / {fmtScore(a.max_score)}</span>
                                  </span>
                                ) : (
                                  <span className="text-xs text-faint">pas de cote</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  ) : (
                    <p className="px-5 py-6 text-center text-sm text-muted">Aucune évaluation dans ce cours.</p>
                  )}
                </Card>
              ))}
            </div>
          )}

          {tab === "tests" && (
            <Card className="overflow-hidden">
              {data.attempts.length ? (
                <div className="divide-y divide-line">
                  {data.attempts.map((t) => {
                    const st = STATUS[t.status] ?? STATUS.submitted;
                    return (
                      <Link key={t.id} href={`/dashboard/exams/${t.exam_id}/attempts/${t.id}`} className="flex items-center gap-4 px-5 py-3.5 hover:bg-subtle">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium">
                            {t.title} {t.attempt_no > 1 && <span className="text-muted">· tentative {t.attempt_no}</span>}
                          </div>
                          <div className="truncate text-xs text-muted">
                            {t.course_code} · {fmtDateTime(t.submitted_at || t.started_at)}
                            {t.submit_reason && t.submit_reason !== "submit" ? ` · dépôt auto (${t.submit_reason === "timeout" ? "temps" : "infractions"})` : ""}
                          </div>
                        </div>
                        {t.violations > 0 && (
                          <span className="inline-flex items-center gap-1 text-xs text-red-600 dark:text-red-400">
                            <ShieldAlert className="h-3.5 w-3.5" /> {t.violations}
                          </span>
                        )}
                        <Badge tone={st.tone}>{st.label}</Badge>
                        <span className="w-20 text-right text-sm tabular">
                          {t.score != null ? (
                            <>
                              <b>{fmtScore(t.score)}</b>
                              <span className="text-muted">/{fmtScore(t.max_score)}</span>
                            </>
                          ) : (
                            <span className="text-faint">—</span>
                          )}
                        </span>
                        <ExternalLink className="h-3.5 w-3.5 text-faint" />
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <EmptyState icon={<ListChecks className="h-5 w-5" />} title="Aucun test passé" />
              )}
            </Card>
          )}

          {tab === "history" && (
            <Card className="p-5">
              {data.history.length ? (
                <ol className="relative space-y-4 border-l border-line pl-5">
                  {data.history.map((h) => (
                    <li key={h.id} className="relative">
                      <span
                        className={cn(
                          "absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-surface",
                          h.action === "create" ? "bg-success-500" : h.action === "update" ? "bg-brand-500" : "bg-red-500"
                        )}
                      />
                      <div className="text-sm">
                        <span className="font-medium">{h.label}</span> <span className="text-muted">· {h.course_code}</span>
                      </div>
                      <div className="mt-0.5 text-sm">
                        {h.action === "create" && (
                          <>
                            Cote saisie : <b className="tabular">{val(h.new_score, h.new_absent)}</b>
                          </>
                        )}
                        {h.action === "update" && (
                          <>
                            <span className="text-muted line-through tabular">{val(h.old_score, h.old_absent)}</span> → <b className="tabular">{val(h.new_score, h.new_absent)}</b>
                          </>
                        )}
                        {h.action === "delete" && (
                          <>
                            Cote supprimée (<span className="tabular">{val(h.old_score, h.old_absent)}</span>)
                          </>
                        )}
                        <span className="text-muted"> / {fmtScore(h.max_score)}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-faint">
                        {fmtDateTime(h.changed_at)} · {h.changed_by_name}
                        {h.source && h.source !== "manual" ? ` · ${h.source === "exam" ? "test en ligne" : "import"}` : ""}
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <EmptyState icon={<History className="h-5 w-5" />} title="Aucune modification" />
              )}
            </Card>
          )}

          {tab === "forms" && isAdmin && (
            <Card className="overflow-hidden">
              {data.forms.length ? (
                <ul className="divide-y divide-line">
                  {data.forms.map((f) => (
                    <li key={f.id}>
                      <Link href={`/dashboard/forms/${f.id}/responses`} className="flex items-center justify-between px-5 py-3 text-sm hover:bg-subtle">
                        <span className="font-medium">{f.title}</span>
                        <span className="text-xs text-muted">{fmtDateTime(f.submitted_at)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState icon={<ClipboardList className="h-5 w-5" />} title="Aucune réponse à un formulaire" />
              )}
            </Card>
          )}

          {tab === "activity" && isAdmin && (
            <Card className="overflow-hidden">
              {data.activity.length ? (
                <ul className="divide-y divide-line">
                  {data.activity.map((a) => (
                    <li key={a.id} className="flex items-center justify-between px-5 py-3 text-sm">
                      <span>
                        {a.action}
                        {a.entity ? <span className="text-muted"> · {a.entity}</span> : null}
                      </span>
                      <span className="text-xs text-muted">{fmtDateTime(a.created_at)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState icon={<Activity className="h-5 w-5" />} title="Aucune activité enregistrée" />
              )}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

function val(score: number | null, absent: boolean | null) {
  if (absent) return "ABS";
  return score != null ? fmtScore(score) : "—";
}

function Mini({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="bg-surface px-3 py-3 text-center">
      <div className="text-[11px] text-muted">{label}</div>
      <div className={cn("mt-0.5 text-lg font-semibold tabular", tone)}>{value}</div>
    </div>
  );
}

function Info({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 text-faint [&>svg]:h-4 [&>svg]:w-4">{icon}</span>
      <div className="min-w-0">
        <dt className="text-xs text-muted">{label}</dt>
        <dd className="truncate">{value || <span className="text-faint">—</span>}</dd>
      </div>
    </div>
  );
}
