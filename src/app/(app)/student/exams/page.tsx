"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CalendarClock, Clock, ListChecks, Timer } from "lucide-react";
import { Card, PageHeader } from "@/components/ui/layout";
import { Tabs } from "@/components/ui/tabs";
import { Badge, EmptyState, Loader } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { useQuery } from "@/hooks/use-query";
import { useUser } from "@/components/shell/app-shell";
import { countdown, fmtDateTime, fmtScore } from "@/lib/utils";

type StudentExam = {
  id: string;
  title: string;
  description: string | null;
  starts_at: string | null;
  ends_at: string | null;
  duration_minutes: number | null;
  max_attempts: number;
  course_code: string;
  course_name: string;
  course_color: string;
  questions_count: number;
  total_points: number;
  availability: "open" | "upcoming" | "closed" | "draft";
  attempts: { id: string; status: string; score: number | null; max_score: number | null; submitted_at: string | null }[];
};

export default function StudentExams() {
  const me = useUser();
  const { data, loading } = useQuery<StudentExam[]>("/api/exams", { live: ["exams", "attempts"], when: (s) => s.scope !== "attempts" || !!s.user_ids?.includes(me.id) });
  const [tab, setTab] = useState<"open" | "upcoming" | "done">("open");
  const groups = useMemo(() => {
    const d = data || [];
    return {
      open: d.filter((e) => e.availability === "open" && (e.attempts.length < e.max_attempts || e.attempts.some((a) => a.status === "in_progress"))),
      upcoming: d.filter((e) => e.availability === "upcoming"),
      done: d.filter((e) => e.availability === "closed" || (e.attempts.length >= e.max_attempts && !e.attempts.some((a) => a.status === "in_progress"))),
    };
  }, [data]);
  const list = groups[tab];

  return (
    <>
      <PageHeader title="Tests en ligne" description="Passez vos tests sur l’app. Vos réponses sont enregistrées automatiquement." />
      <Tabs
        value={tab}
        onChange={setTab}
        className="mb-6"
        items={[
          { value: "open", label: "Disponibles", count: groups.open.length },
          { value: "upcoming", label: "À venir", count: groups.upcoming.length },
          { value: "done", label: "Terminés", count: groups.done.length },
        ]}
      />
      {loading && !data ? (
        <Loader label="Chargement de vos tests…" />
      ) : !list.length ? (
        <Card>
          <EmptyState icon={<ListChecks className="h-5 w-5" />} title={tab === "open" ? "Aucun test disponible" : tab === "upcoming" ? "Aucun test programmé" : "Aucun test terminé"} />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((e) => {
            const inProg = e.attempts.find((a) => a.status === "in_progress");
            const last = [...e.attempts].reverse().find((a) => a.status !== "in_progress");
            return (
              <Link key={e.id} href={`/student/exams/${e.id}`} className="card flex flex-col p-5 transition hover:-translate-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: e.course_color }} />
                  <span className="font-mono text-xs text-muted">{e.course_code}</span>
                  <span className="ml-auto">
                    {inProg ? <Badge tone="blue">En cours</Badge> : e.availability === "open" ? <Badge tone="green">Ouvert</Badge> : e.availability === "upcoming" ? <Badge tone="amber">Bientôt</Badge> : <Badge>Fermé</Badge>}
                  </span>
                </div>
                <h3 className="mt-3 text-lg font-semibold">{e.title}</h3>
                {e.description && <p className="mt-1 line-clamp-2 text-sm text-muted">{e.description}</p>}
                <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                  <span className="inline-flex items-center gap-1">
                    <ListChecks className="h-3.5 w-3.5" /> {e.questions_count} questions · {fmtScore(e.total_points)} pts
                  </span>
                  {e.duration_minutes && (
                    <span className="inline-flex items-center gap-1">
                      <Timer className="h-3.5 w-3.5" /> {e.duration_minutes} min
                    </span>
                  )}
                  {e.availability === "upcoming" && e.starts_at && (
                    <span className="inline-flex items-center gap-1">
                      <CalendarClock className="h-3.5 w-3.5" /> {fmtDateTime(e.starts_at)}
                    </span>
                  )}
                  {e.availability === "open" && e.ends_at && (
                    <span className="inline-flex items-center gap-1 text-amber-600">
                      <Clock className="h-3.5 w-3.5" /> ferme dans {countdown(e.ends_at)}
                    </span>
                  )}
                </div>
                <div className="mt-auto flex items-center justify-between pt-5">
                  {last?.score != null ? (
                    <span className="text-sm">
                      Note : <b className="tabular">{fmtScore(last.score)}</b> / {fmtScore(last.max_score)}
                    </span>
                  ) : last ? (
                    <span className="text-sm text-muted">{last.status === "pending_review" ? "En attente de correction" : "Copie déposée"}</span>
                  ) : (
                    <span className="text-xs text-muted">
                      {e.attempts.length}/{e.max_attempts} tentative(s)
                    </span>
                  )}
                  {tab === "open" && (
                    <Button size="sm" variant="primary">
                      {inProg ? "Reprendre" : "Commencer"}
                    </Button>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
