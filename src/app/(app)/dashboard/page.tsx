"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  GraduationCap,
  History,
  LayoutGrid,
  ListChecks,
  PenLine,
  Radio,
  UserCog,
  Users,
  Wifi,
} from "lucide-react";
import { Card, CardHeader, KpiGrid, Kpis } from "@/components/ui/layout";
import { Tabs, useTabState } from "@/components/ui/tabs";
import { Avatar, Progress, PageLoader } from "@/components/ui/feedback";
import { AreaChart, BarChart, Donut, Gauge } from "@/components/ui/charts";
import { Button } from "@/components/ui/button";
import { useQuery } from "@/hooks/use-query";
import { useDisabledFeatures, useUser } from "@/components/shell/app-shell";
import { useRealtimeCtx } from "@/components/realtime-provider";
import { AppsDashboardCard, GroupsDashboardCard } from "@/components/groups/widgets";
import { PushPrompt } from "@/components/push-prompt";
import { cn, fmtDateTime, fmtScore, fmtTime, relTime, scoreTone } from "@/lib/utils";

type Dash = {
  counts: { students: number; teachers: number; courses: number; exams_published: number; attempts_live: number; pending_reviews: number; forms_open: number; my_students: number };
  distribution: { label: string; value: number }[];
  avg_pct: number | null;
  pass_rate: number | null;
  activity: { day: string; grades: number; submissions: number }[];
  courses: { id: string; code: string; name: string; color: string; students: number; avg_pct: number | null; assessments: number; grades_count: number }[];
  recent: { changed_at: string; new_score: number | null; old_score: number | null; new_absent: boolean | null; action: string; student_name: string; max_score: number; label: string; code: string }[];
  upcoming: { id: string; title: string; starts_at: string; type: string; color: string | null; code: string | null }[];
  pending: { id: string; submitted_at: string; full_name: string; title: string; exam_id: string }[];
  log: { action: string; entity: string | null; created_at: string; full_name: string | null }[];
};

const ACTION: Record<string, string> = {
  login: "s'est connecté",
  user_create: "a créé un compte",
  users_import: "a importé des comptes",
  course_create: "a créé un cours",
  exam_create: "a créé un test",
  form_create: "a créé un formulaire",
  grades_email: "a envoyé des cotes par e-mail",
  attempt_grade: "a corrigé une copie",
  document_upload: "a ajouté un document",
  settings_update: "a modifié les paramètres",
};

const TABS = ["overview", "results", "todo", "journal"] as const;
type Tab = (typeof TABS)[number];

const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
const deltaOf = (cur: number, prev: number) => (prev ? ((cur - prev) / prev) * 100 : null);

export default function Dashboard() {
  const me = useUser();
  const off = useDisabledFeatures();
  const { online, people } = useRealtimeCtx();
  const { data, error, refetch } = useQuery<Dash>("/api/dashboard", { live: ["grades", "attempts", "users", "courses", "exams", "forms"] });
  const [tab, setTab] = useTabState<Tab>("overview", TABS);
  const [range, setRange] = useState<"14" | "7">("14");
  const hour = new Date().getHours();

  if (!data && error)
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <h1 className="text-lg font-semibold">Le tableau de bord n&apos;a pas pu se charger</h1>
        <p className="mt-1.5 break-words text-sm text-muted">{error}</p>
        <Button className="mt-5" variant="primary" onClick={() => refetch()}>
          Réessayer
        </Button>
      </div>
    );
  if (!data) return <PageLoader label="Chargement du tableau de bord…" />;

  // Valeurs toujours numériques : une valeur manquante ne doit jamais produire de NaN à l'écran
  const all = (data.activity || []).map((a) => ({ ...a, grades: Number(a.grades) || 0, submissions: Number(a.submissions) || 0 }));
  const grades = all.map((a) => a.grades);
  const subs = all.map((a) => a.submissions);
  const act = range === "7" ? all.slice(-7) : all;

  return (
    <div className="space-y-6">
      <PushPrompt />
      {/* En-tête */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">Gérez et suivez votre activité pédagogique</p>
          <h1 className="text-3xl font-semibold tracking-tight">
            {hour < 12 ? "Bonjour" : hour < 18 ? "Bon après-midi" : "Bonsoir"}, {me.first_name}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {!off.includes("grades") && (
            <Link href="/dashboard/grades">
              <Button variant="primary" icon={<PenLine className="h-4 w-4" />}>
                Saisir des cotes
              </Button>
            </Link>
          )}
          {!off.includes("exams") && (
            <Link href="/dashboard/exams?new=1">
              <Button icon={<ListChecks className="h-4 w-4" />}>Nouveau test</Button>
            </Link>
          )}
        </div>
      </div>

      {/* KPI avec tendance */}
      <KpiGrid
        items={[
          {
            label: "Cotes saisies · 7 jours",
            value: sum(grades.slice(-7)),
            delta: deltaOf(sum(grades.slice(-7)), sum(grades.slice(0, 7))),
            sub: "vs 7 jours précédents",
            chart: { type: "bars", values: grades.slice(-7), color: "#3b82f6" },
          },
          {
            label: "Copies déposées · 7 jours",
            value: sum(subs.slice(-7)),
            delta: deltaOf(sum(subs.slice(-7)), sum(subs.slice(0, 7))),
            sub: "vs 7 jours précédents",
            chart: { type: "line", values: subs, color: "#10b981" },
          },
          {
            label: "Taux de réussite",
            value: data.pass_rate != null ? fmtScore(data.pass_rate, 1) : "—",
            unit: data.pass_rate != null ? "%" : undefined,
            sub: "Cotes ≥ 50 % du maxima",
            chart: { type: "bars", values: data.distribution.map((d) => d.value), color: "#10b981" },
          },
          {
            label: "Moyenne générale",
            value: data.avg_pct != null ? fmtScore(data.avg_pct, 1) : "—",
            unit: data.avg_pct != null ? "%" : undefined,
            sub: `${sum(data.distribution.map((d) => d.value))} cote(s)`,
          },
        ]}
      />

      {/* KPI minimaux (sans tendance) */}
      <Kpis
        items={[
          me.role === "admin"
            ? { label: "Étudiants actifs", value: data.counts.students, icon: <GraduationCap />, sub: `${data.counts.teachers} enseignant(s)` }
            : { label: "Mes étudiants", value: data.counts.my_students, icon: <Users /> },
          { label: "Cours", value: data.counts.courses, icon: <BookOpen /> },
          { label: "Tests en cours", value: data.counts.attempts_live, icon: <Radio />, tone: data.counts.attempts_live ? "blue" : "default", sub: `${data.counts.exams_published} publié(s)` },
          { label: "Copies à corriger", value: data.counts.pending_reviews, icon: <ClipboardCheck />, tone: data.counts.pending_reviews ? "amber" : "default" },
          {
            label: "En ligne",
            value: online.size,
            icon: <Wifi />,
            tone: "green",
            sub: people.length ? people.slice(0, 2).map((p) => p.name.split(" ")[0]).join(", ") + (people.length > 2 ? "…" : "") : "temps réel",
          },
        ]}
      />

      {/* Groupes de travail et applications */}
      <div className="grid gap-6 empty:hidden lg:grid-cols-2">
        <GroupsDashboardCard />
        <AppsDashboardCard manage={me.role === "admin"} />
      </div>

      {/* Onglets : évite une page trop longue */}
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: "overview", label: "Vue d'ensemble", icon: <LayoutGrid /> },
          { value: "results", label: "Résultats", icon: <BarChart3 /> },
          { value: "todo", label: "À traiter", icon: <ClipboardList />, count: data.pending.length + data.upcoming.length || undefined },
          { value: "journal", label: "Journal", icon: <History /> },
        ]}
      />

      {tab === "overview" && (
        <div className="grid gap-6 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardHeader
              icon={<Activity />}
              title="Activité"
              description="Cotes saisies et copies déposées"
              action={
                <Tabs
                  variant="segmented"
                  value={range}
                  onChange={setRange}
                  items={[
                    { value: "7", label: "7 jours" },
                    { value: "14", label: "14 jours" },
                  ]}
                />
              }
            />
            <div className="p-5">
              <AreaChart
                labels={act.map((a) => new Date(a.day).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" }))}
                series={[
                  { name: "Cotes saisies", values: act.map((a) => a.grades), color: "#2563eb" },
                  { name: "Copies déposées", values: act.map((a) => a.submissions), color: "#10b981" },
                ]}
                height={240}
              />
            </div>
          </Card>
          <Card>
            <CardHeader icon={<ClipboardCheck />} title="Taux de réussite" description="Cotes ≥ 50 % du maxima" />
            <div className="p-6">
              <Gauge value={data.pass_rate ?? 0} max={100} sub="1" />
              <p className="mt-4 border-t border-line pt-4 text-center text-sm text-muted">
                Moyenne générale :{" "}
                <b className={scoreTone(data.avg_pct)}>{data.avg_pct != null ? `${fmtScore(data.avg_pct, 1)} %` : "—"}</b>
              </p>
            </div>
          </Card>
        </div>
      )}

      {tab === "results" && (
        <div className="grid gap-6 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardHeader icon={<BarChart3 />} title="Répartition des cotes" description="En pourcentage du maxima" />
            <div className="p-5">
              <BarChart data={data.distribution.map((d) => ({ label: `${d.label}%`, value: d.value }))} height={240} tone="green" />
            </div>
          </Card>
          <Card>
            <CardHeader icon={<BookOpen />} title="Aperçu" />
            <div className="p-5">
              <Donut
                data={[
                  { label: "Cours", value: data.counts.courses, color: "#0b2a5b" },
                  { label: "Tests publiés", value: data.counts.exams_published, color: "#3b82f6" },
                  { label: "Formulaires ouverts", value: data.counts.forms_open, color: "#10b981" },
                ]}
                center={
                  <div>
                    <div className="text-2xl font-semibold tabular">{data.counts.courses}</div>
                    <div className="text-xs text-muted">cours</div>
                  </div>
                }
              />
            </div>
          </Card>
          <Card className="xl:col-span-3">
            <CardHeader icon={<BookOpen />} title="Moyenne par cours" action={<Link href="/dashboard/courses" className="text-xs text-accent">Tous les cours</Link>} />
            <div className="divide-y divide-line">
              {data.courses.map((c) => (
                <Link key={c.id} href={`/dashboard/courses/${c.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-subtle">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[11px] font-bold text-white" style={{ background: c.color }}>
                    {c.code.slice(0, 3)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{c.name}</div>
                    <div className="text-xs text-muted">
                      {c.students} étudiant(s) · {c.assessments} évaluation(s)
                    </div>
                  </div>
                  <div className="hidden w-48 sm:block">
                    <Progress value={c.avg_pct ?? 0} tone={(c.avg_pct ?? 0) >= 50 ? "green" : "amber"} />
                  </div>
                  <span className={cn("w-16 text-right text-sm font-semibold tabular", scoreTone(c.avg_pct))}>{c.avg_pct != null ? `${fmtScore(c.avg_pct, 0)}%` : "—"}</span>
                </Link>
              ))}
              {!data.courses.length && <p className="px-5 py-10 text-center text-sm text-muted">Aucun cours</p>}
            </div>
          </Card>
        </div>
      )}

      {tab === "todo" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader icon={<ClipboardList />} title="Copies à corriger" description={`${data.counts.pending_reviews} en attente`} />
            <div className="divide-y divide-line">
              {data.pending.map((p) => (
                <Link key={p.id} href={`/dashboard/exams/${p.exam_id}/attempts/${p.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-subtle">
                  <Avatar name={p.full_name} size={30} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{p.full_name}</div>
                    <div className="truncate text-xs text-muted">
                      {p.title} · {relTime(p.submitted_at)}
                    </div>
                  </div>
                  <ArrowUpRight className="h-4 w-4 text-faint" />
                </Link>
              ))}
              {!data.pending.length && <p className="px-5 py-10 text-center text-sm text-muted">Rien à corriger 🎉</p>}
            </div>
          </Card>
          <Card>
            <CardHeader icon={<CalendarDays />} title="À venir" action={<Link href="/calendar" className="text-xs text-accent">Calendrier</Link>} />
            <div className="divide-y divide-line">
              {data.upcoming.map((e) => (
                <div key={e.id} className="flex items-center gap-3 px-5 py-3">
                  <span className="h-9 w-1 rounded-full" style={{ background: e.color || "#2563eb" }} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{e.title}</div>
                    <div className="text-xs text-muted">
                      {fmtDateTime(e.starts_at)} {e.code && `· ${e.code}`}
                    </div>
                  </div>
                </div>
              ))}
              {!data.upcoming.length && <p className="px-5 py-10 text-center text-sm text-muted">Aucun événement à venir</p>}
            </div>
          </Card>
        </div>
      )}

      {tab === "journal" && (
        <div className={cn("grid gap-6", me.role === "admin" && "lg:grid-cols-2")}>
          <Card>
            <CardHeader icon={<History />} title="Dernières saisies de cotes" description="Temps réel" />
            <div className="divide-y divide-line">
              {data.recent.map((r, i) => (
                <div key={i} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                  <span className="w-12 text-xs text-faint tabular">{fmtTime(r.changed_at)}</span>
                  <div className="min-w-0 flex-1 truncate">
                    <b>{r.student_name}</b>{" "}
                    <span className="text-muted">
                      · {r.code} {r.label}
                    </span>
                  </div>
                  {r.action === "update" && <span className="text-xs text-faint line-through">{fmtScore(r.old_score)}</span>}
                  <b className="tabular">{r.new_absent ? "ABS" : r.action === "delete" ? "∅" : fmtScore(r.new_score)}</b>
                  <span className="text-xs text-muted">/{r.max_score}</span>
                </div>
              ))}
              {!data.recent.length && <p className="px-5 py-10 text-center text-sm text-muted">Aucune saisie récente</p>}
            </div>
          </Card>
          {me.role === "admin" && (
            <Card>
              <CardHeader icon={<UserCog />} title="Journal d'activité" />
              <div className="divide-y divide-line">
                {data.log.map((l, i) => (
                  <div key={i} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                    <Avatar name={l.full_name} size={24} />
                    <span className="min-w-0 flex-1 truncate">
                      <b>{l.full_name || "Système"}</b> <span className="text-muted">{ACTION[l.action] ?? l.action.replace(/_/g, " ")}</span>
                    </span>
                    <span className="text-xs text-faint">{relTime(l.created_at)}</span>
                  </div>
                ))}
                {!data.log.length && <p className="px-5 py-10 text-center text-sm text-muted">Aucune activité</p>}
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
