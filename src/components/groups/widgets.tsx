"use client";

import Link from "next/link";
import { AppWindow, CalendarClock, ChevronRight, Plus, Users2 } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Loader } from "@/components/ui/feedback";
import { AppIcon } from "@/components/apps/app-icon";
import { RoleBadge } from "@/components/groups/role-badge";
import { useQuery } from "@/hooks/use-query";
import { useFeature } from "@/components/shell/app-shell";
import { fmtDateTime, relTime } from "@/lib/utils";
import type { GroupRole } from "@/lib/groups-shared";

export type MyGroup = {
  id: string;
  name: string;
  grouping_title: string;
  course_code: string;
  course_name: string;
  course_color: string;
  my_role: GroupRole | "member";
  members: number;
  leader_name: string | null;
  next_meeting: { id: string; title: string; starts_at: string; location: string | null } | null;
  last_message_at: string | null;
};

/** Ligne « mon groupe » (liste étudiant et tableau de bord). */
export function MyGroupRow({ g }: { g: MyGroup }) {
  return (
    <Link href={`/groups/${g.id}`} className="group flex items-center gap-3 px-4 py-3 transition hover:bg-subtle sm:px-5">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white" style={{ background: g.course_color }}>
        <Users2 className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate font-semibold">{g.name}</span>
          {g.my_role !== "member" && <RoleBadge role={g.my_role} />}
        </div>
        <div className="truncate text-xs text-muted">
          {g.course_code} · {g.grouping_title}
        </div>
        {g.next_meeting ? (
          <div className="mt-1 inline-flex max-w-full items-center gap-1 truncate text-xs font-medium text-accent">
            <CalendarClock className="h-3.5 w-3.5 shrink-0" /> {g.next_meeting.title} · {fmtDateTime(g.next_meeting.starts_at)}
          </div>
        ) : (
          <div className="mt-1 truncate text-xs text-faint">
            {g.members} membre(s){g.leader_name && g.my_role !== "leader" ? ` · chef : ${g.leader_name}` : ""}
            {g.last_message_at ? ` · mot ${relTime(g.last_message_at)}` : ""}
          </div>
        )}
      </div>
      <ChevronRight className="h-4 w-4 shrink-0 text-faint transition group-hover:translate-x-0.5 group-hover:text-accent" />
    </Link>
  );
}

/** Tableau de bord étudiant : mes groupes de travail. */
export function MyGroupsCard({ limit = 4 }: { limit?: number }) {
  const on = useFeature("groups");
  const { data } = useQuery<MyGroup[]>(on ? "/api/groups?mine=1" : null, { live: ["groups"] });
  if (!on || (data && !data.length)) return null;
  return (
    <Card>
      <CardHeader icon={<Users2 />} title="Mes groupes de travail" action={<Link href="/student/groups" className="text-xs text-accent">Tout voir</Link>} />
      {!data ? (
        <Loader label="Chargement des groupes…" size="md" className="py-8" />
      ) : (
        <div className="divide-y divide-line">
          {data.slice(0, limit).map((g) => (
            <MyGroupRow key={g.id} g={g} />
          ))}
        </div>
      )}
    </Card>
  );
}

type Grouping = { id: string; title: string; course_code: string; course_color: string; groups: number; students: number; upcoming_meetings: number; created_at: string };

/** Tableau de bord enseignant : groupes de travail récents. */
export function GroupsDashboardCard() {
  const on = useFeature("groups");
  const { data } = useQuery<Grouping[]>(on ? "/api/groups" : null, { live: ["groups"] });
  if (!on) return null;
  return (
    <Card className="flex flex-col">
      <CardHeader
        icon={<Users2 />}
        title="Groupes de travail"
        description={data ? `${data.length} groupement(s)` : undefined}
        action={
          <Link href="/dashboard/groups?new=1">
            <Button size="xs" variant="outline" icon={<Plus className="h-3.5 w-3.5" />}>
              Créer
            </Button>
          </Link>
        }
      />
      {!data ? (
        <Loader label="Chargement…" size="md" className="py-8" />
      ) : !data.length ? (
        <p className="flex-1 px-5 py-8 text-center text-sm text-muted">Répartissez les étudiants d&apos;un cours en groupes en quelques clics.</p>
      ) : (
        <div className="flex-1 divide-y divide-line">
          {data.slice(0, 4).map((g) => (
            <Link key={g.id} href={`/dashboard/groups/${g.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-subtle">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: g.course_color }} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{g.title}</div>
                <div className="truncate text-xs text-muted">
                  {g.course_code} · {g.groups} groupe(s) · {g.students} étudiant(s)
                </div>
              </div>
              {g.upcoming_meetings > 0 && (
                <span className="inline-flex shrink-0 items-center gap-1 text-xs text-accent">
                  <CalendarClock className="h-3.5 w-3.5" /> {g.upcoming_meetings}
                </span>
              )}
            </Link>
          ))}
        </div>
      )}
      {!!data?.length && (
        <Link href="/dashboard/groups" className="border-t border-line px-5 py-2.5 text-center text-xs text-accent hover:bg-subtle">
          Tous les groupes
        </Link>
      )}
    </Card>
  );
}

type App = { key: string; name: string; description: string; icon: "terminal" | "app"; color: string; category: string };

/** Tableau de bord : applications accessibles. */
export function AppsDashboardCard({ manage }: { manage?: boolean }) {
  const on = useFeature("apps");
  const { data } = useQuery<App[]>(on ? "/api/apps" : null, { live: ["apps"] });
  if (!on || (data && !data.length && !manage)) return null;
  return (
    <Card className="flex flex-col">
      <CardHeader
        icon={<AppWindow />}
        title="Applications"
        description={data ? `${data.length} disponible(s)` : undefined}
        action={
          manage ? (
            <Link href="/dashboard/apps" className="text-xs text-accent">
              Gérer l&apos;accès
            </Link>
          ) : (
            <Link href="/apps" className="text-xs text-accent">
              Tout voir
            </Link>
          )
        }
      />
      {!data ? (
        <Loader label="Chargement…" size="md" className="py-8" />
      ) : !data.length ? (
        <p className="flex-1 px-5 py-8 text-center text-sm text-muted">Aucune application.</p>
      ) : (
        <div className="grid flex-1 gap-px bg-line sm:grid-cols-2">
          {data.map((a) => (
            <Link key={a.key} href={`/apps/${a.key}`} className="group flex items-center gap-3 bg-surface px-5 py-4 hover:bg-subtle">
              <AppIcon app={a} size={40} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">{a.name}</div>
                <div className="truncate text-xs text-muted">{a.category}</div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-faint transition group-hover:translate-x-0.5 group-hover:text-accent" />
            </Link>
          ))}
        </div>
      )}
    </Card>
  );
}

