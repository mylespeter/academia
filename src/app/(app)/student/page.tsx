"use client";

import Link from "next/link";
import { BarChart3, ChevronRight, CalendarDays, ClipboardList, Clock, FolderOpen, ListChecks } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/layout";
import { Tabs, useTabState } from "@/components/ui/tabs";
import { Badge, Loader, LoadingValue } from "@/components/ui/feedback";
import { useQuery } from "@/hooks/use-query";
import { useDisabledFeatures, useUser } from "@/components/shell/app-shell";
import { featureOfPath } from "@/lib/features-shared";
import { AppsDashboardCard, MyGroupsCard } from "@/components/groups/widgets";
import { PushPrompt } from "@/components/push-prompt";
import { countdown, fmtDateTime, fmtScore, pct, relTime, scoreTone, cn } from "@/lib/utils";

type Summary = {
  average_pct: number | null;
  grades_count: number;
  new_grades: number;
  recent_grades: { score: number | null; max_score: number; updated_at: string; is_absent: boolean; course_name: string; code: string; label: string }[];
  exams: { id: string; title: string; starts_at: string | null; ends_at: string | null; duration_minutes: number | null; code: string; course_name: string; availability: string; attempts: number; max_attempts: number; in_progress: number }[];
  exams_open: number;
  forms: { id: string; title: string; closes_at: string | null; course_name: string | null; answered: number }[];
  forms_todo: number;
  new_documents: number;
  courses: number;
};

export default function StudentHome() {
  const me = useUser();
  const off = useDisabledFeatures();
  const { data } = useQuery<Summary>("/api/dashboard?view=student", {
    live: ["grades", "exams", "forms", "documents", "attempts"],
    when: (s) => s.scope !== "attempts" || !!s.user_ids?.includes(me.id),
  });
  const nextForm = (data?.forms ?? []).filter((f) => !f.answered && f.closes_at).sort((a, b) => +new Date(a.closes_at!) - +new Date(b.closes_at!))[0];
  const hour = new Date().getHours();
  const [tab, setTab] = useTabState<"exams" | "forms" | "grades">("exams", ["exams", "forms", "grades"]);

  const allActions = [
    {
      href: "/student/grades",
      icon: <BarChart3 />,
      tint: "text-navy-800 bg-navy-50 dark:text-brand-300 dark:bg-brand-500/15",
      title: "Mes cotes",
      count: data?.grades_count,
      unit: "publiée(s)",
      desc: data?.new_grades ? `${data.new_grades} nouvelle(s) cette semaine` : "Consulter mes résultats",
      highlight: !!data?.new_grades,
    },
    {
      href: "/student/exams",
      icon: <ListChecks />,
      tint: "text-brand-700 bg-brand-50 dark:text-brand-300 dark:bg-brand-500/15",
      title: "Passer un test",
      count: data?.exams_open,
      unit: "disponible(s)",
      desc: data?.exams_open ? "Un test vous attend" : "Aucun test ouvert",
      highlight: !!data?.exams_open,
    },
    {
      href: "/student/forms",
      icon: <ClipboardList />,
      tint: "text-success-700 bg-success-50 dark:text-success-400 dark:bg-success-500/15",
      title: "Formulaires",
      count: data?.forms_todo,
      unit: "à remplir",
      desc: nextForm ? `« ${nextForm.title} » · ${countdown(nextForm.closes_at)}` : "Rien à remplir",
      highlight: !!data?.forms_todo,
    },
    {
      href: "/student/documents",
      icon: <FolderOpen />,
      tint: "text-cyan-700 bg-cyan-50 dark:text-cyan-300 dark:bg-cyan-500/15",
      title: "Documents",
      count: data?.new_documents,
      unit: "nouveau(x)",
      desc: "Supports de cours",
      highlight: !!data?.new_documents,
    },
  ];
  const actions = allActions.filter((a) => { const f = featureOfPath(a.href); return !(f && off.includes(f)); });
  const tabItems = [
    { value: "exams" as const, label: "Tests en ligne", icon: <ListChecks />, count: data?.exams?.length, f: "exams" },
    { value: "forms" as const, label: "Formulaires", icon: <ClipboardList />, count: data?.forms?.length, f: "forms" },
    { value: "grades" as const, label: "Dernières cotes", icon: <BarChart3 />, count: data?.recent_grades?.length, f: "grades" },
  ].filter((t) => !off.includes(t.f as never));
  const cur = tabItems.some((t) => t.value === tab) ? tab : tabItems[0]?.value;

  return (
    <div className="space-y-8">
      <PushPrompt />
      <div>
        <p className="text-sm text-muted">{hour < 12 ? "Bonjour" : hour < 18 ? "Bon après-midi" : "Bonsoir"},</p>
        <h1 className="text-3xl font-semibold tracking-tight">{me.first_name} 👋</h1>
        <p className="mt-1 text-sm text-muted">Que voulez-vous faire aujourd&apos;hui ?</p>
      </div>

      <div className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 xl:grid-cols-4">
        {actions.map((a) => (
          <Link key={a.href} href={a.href} className="group flex flex-col bg-surface p-5 transition hover:bg-subtle">
            <div className="flex items-center gap-2.5">
              <span className={cn("grid h-8 w-8 place-items-center rounded-lg [&>svg]:h-4 [&>svg]:w-4", a.tint)}>{a.icon}</span>
              <span className="text-[15px] font-semibold">{a.title}</span>
              <ChevronRight className="ml-auto h-4 w-4 text-faint transition group-hover:translate-x-0.5 group-hover:text-accent" />
            </div>
            <div className="mt-4 flex items-baseline gap-1.5">
              <span className={cn("text-3xl font-semibold tracking-tight tabular", !a.highlight && "text-muted")}><LoadingValue loading={!data} size="md">{a.count ?? 0}</LoadingValue></span>
              <span className="text-sm text-muted">{a.unit}</span>
            </div>
            <p className="mt-1 truncate text-xs text-muted">{data ? a.desc : "Chargement…"}</p>
          </Link>
        ))}
      </div>

      {/* Groupes de travail et applications (masqués s'il n'y en a pas) */}
      <div className="grid gap-6 empty:hidden lg:grid-cols-2">
        <MyGroupsCard />
        <AppsDashboardCard />
      </div>

      <div>
        <div className="min-w-0 space-y-4">
          {tabItems.length > 0 && <Tabs value={cur!} onChange={setTab} items={tabItems.map(({ f: _f, ...t }) => t)} />}
          {cur === "exams" && (
        <Card>
          <CardHeader title="Tests disponibles" icon={<ListChecks />} action={<Link href="/student/exams" className="text-xs text-accent">Tout voir</Link>} />
          <div className="divide-y divide-line">
            {(data?.exams ?? []).slice(0, 5).map((e) => (
              <Link key={e.id} href={`/student/exams/${e.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-subtle">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{e.title}</div>
                  <div className="text-xs text-muted">
                    {e.code} · {e.availability === "open" ? (e.ends_at ? `ferme dans ${countdown(e.ends_at)}` : "ouvert") : `ouvre ${fmtDateTime(e.starts_at)}`}
                  </div>
                </div>
                {e.in_progress ? (
                  <Badge tone="blue">En cours</Badge>
                ) : e.availability === "open" ? (
                  e.attempts >= e.max_attempts ? <Badge tone="gray">Fait</Badge> : <Badge tone="green">Disponible</Badge>
                ) : (
                  <Badge tone="amber">Bientôt</Badge>
                )}
              </Link>
            ))}
            {!data && <Loader label="Chargement des tests…" size="md" className="py-10" />}
            {data && !data.exams?.length && <p className="px-5 py-8 text-center text-sm text-muted">Aucun test à venir</p>}
          </div>
        </Card>
          )}
          {cur === "forms" && (
        <Card>
          <CardHeader title="Formulaires à remplir" icon={<ClipboardList />} action={<Link href="/student/forms" className="text-xs text-accent">Tout voir</Link>} />
          <div className="divide-y divide-line">
            {(data?.forms ?? []).slice(0, 5).map((f) => (
              <Link key={f.id} href={`/forms/${f.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-subtle">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{f.title}</div>
                  <div className="flex items-center gap-1 text-xs text-muted">
                    {f.closes_at ? (
                      <>
                        <Clock className="h-3 w-3" /> avant le {fmtDateTime(f.closes_at)}
                      </>
                    ) : (
                      f.course_name || "Sans date limite"
                    )}
                  </div>
                </div>
                {f.answered ? <Badge tone="green">Répondu</Badge> : <Badge tone="amber">{f.closes_at ? countdown(f.closes_at) : "À remplir"}</Badge>}
              </Link>
            ))}
            {!data && <Loader label="Chargement des formulaires…" size="md" className="py-10" />}
            {data && !data.forms?.length && <p className="px-5 py-8 text-center text-sm text-muted">Aucun formulaire</p>}
          </div>
        </Card>
          )}
          {cur === "grades" && (
      <Card>
        <CardHeader title="Dernières cotes" icon={<BarChart3 />} action={<Link href="/student/grades" className="text-xs text-accent">Toutes mes cotes</Link>} />
        <div className="grid gap-px bg-line sm:grid-cols-2 lg:grid-cols-3">
          {(data?.recent_grades ?? []).map((g, i) => {
            const p = pct(g.score, g.max_score);
            return (
              <div key={i} className="flex items-center gap-4 bg-surface px-5 py-4">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{g.label}</div>
                  <div className="truncate text-xs text-muted">
                    {g.code} · {relTime(g.updated_at)}
                  </div>
                </div>
                <div className={cn("text-xl font-semibold tabular", g.is_absent ? "text-amber-600" : scoreTone(p))}>
                  {g.is_absent ? "ABS" : fmtScore(g.score)}
                  <span className="text-sm font-normal text-muted">/{fmtScore(g.max_score)}</span>
                </div>
              </div>
            );
          })}
        </div>
        {!data && <Loader label="Chargement des cotes…" size="md" className="py-10" />}
        {data && !data.recent_grades?.length && <p className="px-5 py-8 text-center text-sm text-muted">Aucune cote publiée pour l&apos;instant</p>}
      </Card>
          )}
        </div>
      </div>

      <div className="flex justify-center">
        <Link href="/calendar" className="inline-flex items-center gap-2 text-sm text-accent hover:underline">
          <CalendarDays className="h-4 w-4" /> Voir mon calendrier
        </Link>
      </div>
    </div>
  );
}
