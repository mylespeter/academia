"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CheckCircle2, ClipboardList, Clock } from "lucide-react";
import { Card, PageHeader } from "@/components/ui/layout";
import { Tabs } from "@/components/ui/tabs";
import { Badge, EmptyState, Loader } from "@/components/ui/feedback";
import { useQuery } from "@/hooks/use-query";
import { countdown, fmtDateTime, cn } from "@/lib/utils";

export type RespondForm = {
  id: string;
  title: string;
  description: string | null;
  opens_at: string | null;
  closes_at: string | null;
  course_code: string | null;
  course_name: string | null;
  fields_count: number;
  my_responses: number;
  my_last_response: string | null;
  allow_multiple: boolean;
  window: "open" | "upcoming" | "closed";
};

export default function StudentForms() {
  const { data, loading } = useQuery<RespondForm[]>("/api/forms?scope=respond", { live: ["forms"] });
  const [tab, setTab] = useState<"todo" | "done" | "closed">("todo");
  const g = useMemo(() => {
    const d = data || [];
    return {
      todo: d.filter((f) => f.window !== "closed" && (!f.my_responses || f.allow_multiple)),
      done: d.filter((f) => f.my_responses > 0),
      closed: d.filter((f) => f.window === "closed" && !f.my_responses),
    };
  }, [data]);
  const list = g[tab];

  return (
    <>
      <PageHeader title="Formulaires" description="Questionnaires, fiches de renseignement, évaluations des enseignements…" />
      <Tabs
        value={tab}
        onChange={setTab}
        className="mb-6"
        items={[
          { value: "todo", label: "À remplir", count: g.todo.length },
          { value: "done", label: "Répondus", count: g.done.length },
          { value: "closed", label: "Expirés", count: g.closed.length },
        ]}
      />
      {loading && !data ? (
        <Loader label="Chargement des formulaires…" />
      ) : !list.length ? (
        <Card>
          <EmptyState icon={<ClipboardList className="h-5 w-5" />} title="Rien ici" />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((f) => {
            const urgent = f.closes_at && new Date(f.closes_at).getTime() - Date.now() < 2 * 864e5 && f.window === "open";
            return (
              <Link key={f.id} href={`/forms/${f.id}`} className="card flex flex-col p-5 transition hover:-translate-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted">{f.course_code ? `${f.course_code} · ${f.course_name}` : "Général"}</span>
                  <span className="ml-auto">
                    {f.my_responses ? (
                      <Badge tone="green">
                        <CheckCircle2 className="h-3 w-3" /> Répondu
                      </Badge>
                    ) : f.window === "upcoming" ? (
                      <Badge tone="gray">Bientôt</Badge>
                    ) : f.window === "closed" ? (
                      <Badge tone="red">Expiré</Badge>
                    ) : (
                      <Badge tone="amber">À remplir</Badge>
                    )}
                  </span>
                </div>
                <h3 className="mt-3 text-lg font-semibold">{f.title}</h3>
                {f.description && <p className="mt-1 line-clamp-2 text-sm text-muted">{f.description}</p>}
                <div className="mt-auto pt-4 text-xs">
                  {f.closes_at ? (
                    <span className={cn("inline-flex items-center gap-1", urgent ? "font-semibold text-red-600" : "text-muted")}>
                      <Clock className="h-3.5 w-3.5" />
                      {f.window === "closed" ? `Fermé le ${fmtDateTime(f.closes_at)}` : `À remplir avant le ${fmtDateTime(f.closes_at)} (${countdown(f.closes_at)})`}
                    </span>
                  ) : (
                    <span className="text-muted">Sans date limite · {f.fields_count} question(s)</span>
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
