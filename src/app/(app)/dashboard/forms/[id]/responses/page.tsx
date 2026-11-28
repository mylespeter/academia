"use client";

import { use, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, Pencil } from "lucide-react";
import { Card, CardHeader, Kpis, PageHeader } from "@/components/ui/layout";
import { Tabs } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Progress, PageLoader } from "@/components/ui/feedback";
import { DataTable, type Column } from "@/components/data-table/data-table";
import type { FormField } from "@/components/form/field-input";
import { useQuery } from "@/hooks/use-query";
import { fmtDateTime, fmtScore } from "@/lib/utils";
import { FileIcon } from "@/components/file-icon";

type Resp = { id: string; answers: Record<string, unknown>; submitted_at: string; full_name: string | null; matricule: string | null; email: string | null; promotion: string | null };
type Report = { form: { id: string; title: string; is_anonymous: boolean }; fields: FormField[]; responses: Resp[] };

function display(f: FormField, v: unknown): string {
  if (v === null || v === undefined || v === "") return "";
  const lab = (id: unknown) => f.options.find((o) => o.id === id)?.label ?? String(id);
  if (f.type === "single" || f.type === "dropdown") return lab(v);
  if (f.type === "multiple" && Array.isArray(v)) return v.map(lab).join(", ");
  if (f.type === "file") return (v as { name?: string }).name ?? "fichier";
  return String(v);
}

export default function FormReport({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data } = useQuery<Report>(`/api/forms/${id}/responses`, { live: ["forms"], when: (s) => !s.ids || s.ids.includes(id) });
  const [tab, setTab] = useState<"summary" | "table">("summary");

  const columns = useMemo<Column<Resp>[]>(() => {
    if (!data) return [];
    return [
      { id: "date", header: "Date", accessor: (r) => r.submitted_at, filter: "date", cell: (r) => <span className="text-[13px]">{fmtDateTime(r.submitted_at)}</span> },
      { id: "name", header: "Nom", accessor: (r) => r.full_name, hideable: false },
      { id: "matricule", header: "Matricule", accessor: (r) => r.matricule, filter: "text" },
      { id: "promotion", header: "Promotion", accessor: (r) => r.promotion, filter: "select", hidden: true },
      ...data.fields.map<Column<Resp>>((f) => ({
        id: `f:${f.id}`,
        header: f.label || "(sans titre)",
        accessor: (r) => (f.type === "multiple" ? ((r.answers[f.id] as string[]) || []).map((x) => f.options.find((o) => o.id === x)?.label ?? x) : f.type === "number" || f.type === "scale" ? (r.answers[f.id] as number) ?? null : display(f, r.answers[f.id]) || null),
        filter: f.type === "number" || f.type === "scale" ? "number" : ["single", "multiple", "dropdown"].includes(f.type) ? "select" : f.type === "date" ? "date" : "text",
        minWidth: 160,
        cell: (r) => {
          const v = r.answers[f.id] as { url?: string; name?: string } | undefined;
          if (f.type === "file" && v?.url)
            return (
              <a href={v.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1.5 text-accent hover:underline">
                <FileIcon name={v.name} variant="inline" size={18} />
                <span className="truncate">{v.name}</span>
              </a>
            );
          const s = display(f, r.answers[f.id]);
          return s ? <span className="line-clamp-2">{s}</span> : <span className="text-faint">—</span>;
        },
      })),
    ];
  }, [data]);

  if (!data) return <PageLoader label="Chargement des réponses…" />;
  const n = data.responses.length;

  return (
    <>
      <PageHeader
        title={`Rapport — ${data.form.title}`}
        count={n}
        description={data.form.is_anonymous ? "Réponses anonymes" : "Réponses nominatives — mises à jour en temps réel"}
        actions={
          <>
            <Link href={`/dashboard/forms/${id}`}>
              <Button size="sm" variant="ghost" icon={<Pencil className="h-4 w-4" />}>
                Modifier
              </Button>
            </Link>
            <Button size="sm" variant="primary" icon={<Download className="h-4 w-4" />} onClick={async () => {
              // Fichier généré dans le navigateur à partir des réponses déjà chargées
              const { loadExcelJS, buildFormResponses, downloadWorkbook } = await import("@/lib/xlsx");
              const X = await loadExcelJS();
              const wb = buildFormResponses(X, { fields: data.fields as never, responses: data.responses as never });
              await downloadWorkbook(wb, `reponses-${data.form.title.slice(0, 40)}.xlsx`);
            }}>
              Exporter Excel
            </Button>
          </>
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        className="mb-6"
        items={[
          { value: "summary", label: "Synthèse" },
          { value: "table", label: "Réponses individuelles", count: n },
        ]}
      />
      {tab === "table" ? (
        <DataTable id={`form-resp-${id}`} data={data.responses} columns={columns} rowKey={(r) => r.id} exportName="reponses" quickFilters={["promotion"]} />
      ) : (
        <div className="space-y-4">
          <Kpis
            items={[
              { label: "Réponses", value: n },
              { label: "Dernière réponse", value: <span className="text-base">{n ? fmtDateTime(data.responses[0].submitted_at) : "—"}</span> },
              { label: "Questions", value: data.fields.length },
            ]}
          />
          {data.fields.map((f) => {
            const vals = data.responses.map((r) => r.answers[f.id]).filter((v) => v !== undefined && v !== null && v !== "");
            return (
              <Card key={f.id}>
                <CardHeader title={f.label || "(sans titre)"} description={`${vals.length} réponse(s)`} />
                <div className="p-5">
                  {["single", "multiple", "dropdown"].includes(f.type) ? (
                    <div className="space-y-3">
                      {f.options.map((o) => {
                        const c = vals.filter((v) => (Array.isArray(v) ? v.includes(o.id) : v === o.id)).length;
                        const p = vals.length ? (c / vals.length) * 100 : 0;
                        return (
                          <div key={o.id}>
                            <div className="mb-1 flex justify-between text-sm">
                              <span>{o.label}</span>
                              <span className="tabular text-muted">
                                {c} · {fmtScore(p, 0)}%
                              </span>
                            </div>
                            <Progress value={p} tone="blue" className="h-2" />
                          </div>
                        );
                      })}
                    </div>
                  ) : f.type === "scale" || f.type === "number" ? (
                    (() => {
                      const nums = vals.map(Number).filter((x) => !Number.isNaN(x));
                      const avg = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
                      const counts = new Map<number, number>();
                      nums.forEach((x) => counts.set(x, (counts.get(x) || 0) + 1));
                      const keys = [...counts.keys()].sort((a, b) => a - b);
                      const max = Math.max(1, ...counts.values());
                      return (
                        <div>
                          <div className="text-3xl font-semibold tabular">{avg != null ? fmtScore(avg) : "—"}</div>
                          <div className="text-xs text-muted">moyenne · min {nums.length ? Math.min(...nums) : "—"} · max {nums.length ? Math.max(...nums) : "—"}</div>
                          <div className="mt-4 flex h-28 items-end gap-2">
                            {keys.map((k) => (
                              <div key={k} className="flex flex-1 flex-col items-center gap-1">
                                <div className="w-full rounded-t-md bg-gradient-to-t from-success-500 to-success-400" style={{ height: `${(counts.get(k)! / max) * 90}px` }} />
                                <span className="text-[11px] text-muted">{k}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    <ul className="scrollbar-thin max-h-64 space-y-2 overflow-y-auto">
                      {data.responses
                        .filter((r) => r.answers[f.id])
                        .slice(0, 100)
                        .map((r) => (
                          <li key={r.id} className="rounded-lg bg-subtle px-3 py-2 text-sm">
                            {display(f, r.answers[f.id])}
                            {!data.form.is_anonymous && <span className="ml-2 text-xs text-faint">— {r.full_name}</span>}
                          </li>
                        ))}
                      {!vals.length && <li className="text-sm text-muted">Aucune réponse</li>}
                    </ul>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <Link href="/dashboard/forms" className="mt-6 inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
        <ArrowLeft className="h-4 w-4" /> Tous les formulaires
      </Link>
    </>
  );
}
