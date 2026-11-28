"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { BarChart3, ChevronRight, Laptop, Users } from "lucide-react";
import { Card, PageHeader } from "@/components/ui/layout";
import { Tabs } from "@/components/ui/tabs";
import { Badge, EmptyState, Loader } from "@/components/ui/feedback";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { useQuery } from "@/hooks/use-query";
import { useUser } from "@/components/shell/app-shell";
import { cn, fmtDate, fmtScore, pct, relTime, scoreTone } from "@/lib/utils";

type Item = {
  course_id: string;
  /** « assessment » : évaluation (TD, TP, interro, examen…) · « exam » : test passé sur l'app. */
  kind: "assessment" | "exam";
  exam_id?: string;
  /** graded · none (pas encore coté) · pending_review (en correction) · hidden (note non publiée par l'enseignant) */
  state: "graded" | "none" | "pending_review" | "hidden";
  assessment_id: string;
  number: number;
  max_score: number;
  weight: number;
  held_on: string | null;
  label: string;
  category_name: string;
  category_code: string;
  category_color: string;
  score: number | null;
  is_absent: boolean | null;
  comment: string | null;
  updated_at: string | null;
  source: string | null;
  class_avg: number | null;
};
type CourseGrades = { id: string; code: string; name: string; color: string; credits: number | null; semester: string | null; items: Item[] };

export default function MyGrades() {
  const me = useUser();
  const { data, loading } = useQuery<CourseGrades[]>("/api/me/grades", {
    live: ["grades", "assessments", "attempts", "exams"],
    when: (s) => s.scope !== "grades" || !s.user_ids || s.user_ids.includes(me.id),
  });
  const [view, setView] = useState<"cards" | "table">("cards");

  const flat = useMemo(() => (data || []).flatMap((c) => c.items.map((i) => ({ ...i, course_code: c.code, course_name: c.name }))), [data]);

  const columns: Column<(typeof flat)[number]>[] = [
    { id: "course", header: "Cours", accessor: (r) => r.course_code, filter: "select", cell: (r) => <span className="font-mono text-[13px]">{r.course_code}</span> },
    { id: "label", header: "Évaluation", accessor: (r) => r.label, hideable: false },
    { id: "type", header: "Type", accessor: (r) => r.category_name, filter: "select" },
    {
      id: "score",
      header: "Cote",
      accessor: (r) => r.score,
      filter: "number",
      align: "right",
      cell: (r) =>
        r.is_absent ? (
          <Badge tone="amber">Absent</Badge>
        ) : r.state === "pending_review" ? (
          <Badge tone="amber">En correction</Badge>
        ) : r.state === "hidden" ? (
          <span className="text-faint">non publiée</span>
        ) : r.score == null ? (
          <span className="text-faint">en attente</span>
        ) : (
          <b className={cn("tabular", scoreTone(pct(r.score, r.max_score)))}>
            {fmtScore(r.score)} <span className="font-normal text-muted">/ {fmtScore(r.max_score)}</span>
          </b>
        ),
      exportValue: (r) => (r.is_absent ? "ABS" : r.score ?? ""),
    },
    { id: "max", header: "Maxima", accessor: (r) => Number(r.max_score), filter: "number", align: "right", hidden: true },
    { id: "avg", header: "Moy. classe", accessor: (r) => r.class_avg, filter: "number", align: "right", cell: (r) => (r.class_avg != null ? fmtScore(r.class_avg) : "—") },
    { id: "date", header: "Date", accessor: (r) => r.held_on || r.updated_at, filter: "date", cell: (r) => fmtDate(r.held_on || r.updated_at) },
  ];

  return (
    <>
      <PageHeader
        title="Mes cotes"
        description="Les cotes apparaissent ici dès qu'elles sont publiées par vos enseignants — en temps réel."
        actions={
          <Tabs
            variant="segmented"
            value={view}
            onChange={setView}
            items={[
              { value: "cards", label: "Par cours" },
              { value: "table", label: "Tableau" },
            ]}
          />
        }
      />
      {loading && !data ? (
        <Loader label="Chargement de vos cotes…" />
      ) : !data?.length ? (
        <Card>
          <EmptyState icon={<BarChart3 className="h-5 w-5" />} title="Aucun cours" description="Vous n'êtes inscrit à aucun cours pour l'instant." />
        </Card>
      ) : view === "table" ? (
        <DataTable id="my-grades" data={flat} columns={columns} rowKey={(r) => r.assessment_id} quickFilters={["course", "type"]} exportName="mes-cotes" selectable={false} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {data.map((c) => {
            const scored = c.items.filter((i) => i.score != null);
            const total = scored.reduce((sum, i) => sum + Number(i.score), 0);
            const max = scored.reduce((sum, i) => sum + Number(i.max_score), 0);
            return (
              <Card key={c.id} className="overflow-hidden">
                <div className="flex items-center gap-4 border-b border-line px-5 py-4">
                  <span className="h-10 w-1.5 rounded-full" style={{ background: c.color }} />
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-xs text-muted">{c.code}</div>
                    <div className="truncate font-semibold">{c.name}</div>
                  </div>
                  {/* Total seulement s'il y a plusieurs cotes (sinon il répète la seule cote de la liste) */}
                  {scored.length > 1 ? (
                    <div className="text-right">
                      <div className="text-[11px] text-muted">Total</div>
                      <div className="text-lg font-semibold tabular">
                        {fmtScore(total)}
                        <span className="text-xs font-normal text-muted"> / {fmtScore(max)}</span>
                      </div>
                    </div>
                  ) : (
                    <span className="text-xs text-muted">
                      {c.items.length} évaluation{c.items.length > 1 ? "s" : ""}
                    </span>
                  )}
                </div>
                <ul className="divide-y divide-line">
                  {c.items.map((i) => {
                    const ip = pct(i.score, i.max_score);
                    const fresh = i.updated_at && Date.now() - new Date(i.updated_at).getTime() < 3 * 864e5;
                    return (
                      <li key={i.assessment_id} className="relative flex items-center gap-3 px-5 py-3">
                        {i.kind === "exam" ? (
                          <Laptop className="h-4 w-4 shrink-0 text-success-600 dark:text-success-400" />
                        ) : (
                          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: i.category_color }} />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-sm font-medium">
                            {i.kind === "exam" ? (
                              // Lien vers le test (détails, correction)
                              <Link href={`/student/exams/${i.exam_id}`} className="truncate after:absolute after:inset-0 hover:text-accent">
                                {i.label}
                              </Link>
                            ) : (
                              <span className="truncate">{i.label}</span>
                            )}
                            <span className="shrink-0 text-xs font-normal text-faint">{i.kind === "exam" ? "Test en ligne" : i.category_name}</span>
                            {fresh && <Badge tone="green">nouveau</Badge>}
                          </div>
                          <div className="flex items-center gap-2 text-xs text-muted">
                            {i.updated_at ? relTime(i.updated_at) : "pas encore coté"}
                            {i.class_avg != null && (
                              <span className="inline-flex items-center gap-1">
                                <Users className="h-3 w-3" /> moy. {fmtScore(i.class_avg)}
                              </span>
                            )}
                          </div>
                          {i.comment && <div className="mt-1 text-xs italic text-muted">« {i.comment} »</div>}
                        </div>
                        {i.state === "pending_review" ? (
                          <Badge tone="amber">En correction</Badge>
                        ) : i.state === "hidden" ? (
                          <span className="text-xs text-faint">Note non publiée</span>
                        ) : (
                          <div className={cn("text-right text-lg font-semibold tabular", i.is_absent ? "text-amber-600" : scoreTone(ip))}>
                            {i.is_absent ? "ABS" : i.score != null ? fmtScore(i.score) : <span className="text-faint">—</span>}
                            <span className="text-xs font-normal text-muted"> /{fmtScore(i.max_score)}</span>
                          </div>
                        )}
                        {i.kind === "exam" && <ChevronRight className="h-4 w-4 shrink-0 text-faint" />}
                      </li>
                    );
                  })}
                  {!c.items.length && <li className="px-5 py-6 text-center text-sm text-muted">Aucune cote pour l&apos;instant</li>}
                </ul>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
