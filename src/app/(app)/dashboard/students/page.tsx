"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/lib/navigation";
import { AtSign, BarChart3, BookOpen, CalendarClock, GraduationCap, Hash, ListChecks, User, UserX, Users, Wifi } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { Kpis, PageHeader } from "@/components/ui/layout";
import { Select } from "@/components/ui/form";
import { Avatar, OnlineBadge } from "@/components/ui/feedback";
import { useIsOnline } from "@/components/realtime-provider";
import { useUser } from "@/components/shell/app-shell";
import { useQuery } from "@/hooks/use-query";
import { useCourses } from "@/hooks/use-data";
import { navStart } from "@/lib/client";
import { cn, fmtScore, relTime, scoreTone } from "@/lib/utils";

export type StudentRow = {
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
  gender: string | null;
  avatar_url: string | null;
  is_active: boolean;
  last_seen_at: string | null;
  last_login_at: string | null;
  created_at: string;
  courses: { id: string; code: string; name: string; color: string }[];
  avg_pct: number | null;
  grades_count: number;
  absences: number;
  tests_count: number;
};

function StudentsPage() {
  const me = useUser();
  const router = useRouter();
  const params = useSearchParams();
  const isOnline = useIsOnline();
  const { data: courses } = useCourses();
  const [courseId, setCourseId] = useState(params.get("course") || "");
  const { data, loading } = useQuery<StudentRow[]>(`/api/students${courseId ? `?course_id=${courseId}` : ""}`, {
    live: ["users", "grades", "courses", "attempts"],
  });

  const stats = useMemo(() => {
    const d = data || [];
    const avgs = d.map((s) => s.avg_pct).filter((x): x is number => x != null);
    return {
      total: d.length,
      online: d.filter((s) => isOnline(s.id, s.last_seen_at)).length,
      avg: avgs.length ? avgs.reduce((a, b) => a + Number(b), 0) / avgs.length : null,
      risk: d.filter((s) => s.avg_pct != null && Number(s.avg_pct) < 50).length,
    };
  }, [data, isOnline]);

  const columns: Column<StudentRow>[] = useMemo(
    () => [
      {
        id: "name",
        header: "Étudiant",
        icon: <User />,
        accessor: (s) => s.full_name,
        hideable: false,
        minWidth: 240,
        cell: (s) => (
          <div className="flex items-center gap-3">
            <Avatar name={s.full_name} src={s.avatar_url} size={34} online={isOnline(s.id, s.last_seen_at)} />
            <div className="min-w-0">
              <div className="truncate font-medium">{s.full_name}</div>
              <div className="truncate text-xs text-muted">@{s.username}</div>
            </div>
          </div>
        ),
      },
      { id: "matricule", header: "Matricule", icon: <Hash />, accessor: (s) => s.matricule, filter: "text", cell: (s) => (s.matricule ? <span className="font-mono text-[13px]">{s.matricule}</span> : <span className="text-faint">—</span>) },
      { id: "promotion", header: "Promotion", icon: <GraduationCap />, accessor: (s) => s.promotion, filter: "select" },
      {
        id: "courses",
        header: "Cours",
        icon: <BookOpen />,
        accessor: (s) => s.courses.map((c) => c.code).join(", "),
        filter: "text",
        minWidth: 180,
        cell: (s) => (
          <div className="flex flex-wrap gap-1">
            {s.courses.slice(0, 4).map((c) => (
              <span key={c.id} className="inline-flex items-center gap-1 rounded-md bg-hover px-1.5 py-0.5 text-[11px] font-medium">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: c.color }} />
                {c.code}
              </span>
            ))}
            {s.courses.length > 4 && <span className="text-[11px] text-muted">+{s.courses.length - 4}</span>}
          </div>
        ),
      },
      {
        id: "avg",
        header: "Moyenne",
        icon: <BarChart3 />,
        accessor: (s) => (s.avg_pct != null ? Number(s.avg_pct) : null),
        filter: "number",
        align: "right",
        cell: (s) => (s.avg_pct != null ? <b className={cn("tabular", scoreTone(Number(s.avg_pct)))}>{fmtScore(Number(s.avg_pct), 1)} %</b> : <span className="text-faint">—</span>),
      },
      { id: "grades", header: "Cotes", accessor: (s) => s.grades_count, filter: "number", align: "right" },
      { id: "tests", header: "Tests passés", icon: <ListChecks />, accessor: (s) => s.tests_count, filter: "number", align: "right" },
      { id: "absences", header: "Absences", icon: <UserX />, accessor: (s) => s.absences, filter: "number", align: "right", cell: (s) => <span className={cn("tabular", s.absences ? "text-amber-600" : "text-faint")}>{s.absences}</span> },
      {
        id: "online",
        header: "En ligne",
        icon: <Wifi />,
        accessor: (s) => isOnline(s.id, s.last_seen_at),
        filter: "boolean",
        cell: (s) => <OnlineBadge online={isOnline(s.id, s.last_seen_at)} lastSeen={s.last_seen_at} />,
        exportValue: (s) => (isOnline(s.id, s.last_seen_at) ? "En ligne" : "Hors ligne"),
      },
      { id: "email", header: "E-mail", icon: <AtSign />, accessor: (s) => s.email, filter: "text", hidden: true },
      { id: "username", header: "Nom d'utilisateur", accessor: (s) => s.username, filter: "text", hidden: true },
      { id: "phone", header: "Téléphone", accessor: (s) => s.phone, filter: "text", hidden: true },
      { id: "gender", header: "Sexe", accessor: (s) => s.gender, filter: "select", hidden: true },
      { id: "last_login", header: "Dernière connexion", icon: <CalendarClock />, accessor: (s) => s.last_login_at, filter: "date", hidden: true, cell: (s) => <span className="text-muted">{relTime(s.last_login_at)}</span> },
    ],
    [isOnline]
  );

  return (
    <>
      <PageHeader
        title="Étudiants"
        count={data?.length}
        description={me.role === "admin" ? "Tous les étudiants de l'établissement. Cliquez sur une ligne pour ouvrir la fiche." : "Les étudiants inscrits à vos cours. Cliquez sur une ligne pour ouvrir la fiche."}
        actions={
          <div className="w-full sm:w-72">
            <Select value={courseId} onChange={(e) => setCourseId(e.target.value)}>
              <option value="">{me.role === "admin" ? "Tous les cours" : "Tous mes cours"}</option>
              {(courses || []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
            </Select>
          </div>
        }
      />
      <Kpis
        loading={!data}
        className="mb-6"
        items={[
          { label: "Étudiants", value: stats.total, icon: <Users /> },
          { label: "En ligne", value: stats.online, icon: <Wifi />, tone: stats.online ? "green" : "default" },
          { label: "Moyenne générale", value: stats.avg != null ? `${fmtScore(stats.avg, 1)} %` : "—", icon: <BarChart3 /> },
          { label: "Sous 50 %", value: stats.risk, icon: <UserX />, tone: stats.risk ? "red" : "default" },
        ]}
      />
      <DataTable
        id="students"
        data={data}
        loading={loading}
        columns={columns}
        rowKey={(s) => s.id}
        initialSearch={params.get("q") || ""}
        quickFilters={["promotion", "online"]}
        exportName="etudiants"
        searchPlaceholder="Nom, matricule, e-mail…"
        onRowClick={(s) => {
          navStart();
          router.push(`/dashboard/students/${s.id}`);
        }}
        emptyTitle="Aucun étudiant"
        emptyDescription={me.role === "admin" ? "Aucun compte étudiant pour l'instant." : "Aucun étudiant n'est inscrit à vos cours."}
      />
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <StudentsPage />
    </Suspense>
  );
}
