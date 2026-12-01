"use client";

import { use, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BarChart3, Download, Hash, LayoutList, Pencil, Table2 } from "lucide-react";
import { PageHeader } from "@/components/ui/layout";
import { Tabs } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { EmptyState, PageLoader } from "@/components/ui/feedback";
import { FormStats, type StatsMode } from "@/components/form/form-stats";
import { DataTable, type Column } from "@/components/data-table/data-table";
import type { FormField } from "@/components/form/field-input";
import { useQuery } from "@/hooks/use-query";
import { fmtDateTime } from "@/lib/utils";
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
  /** Chiffres, diagrammes, les deux, ou le tableau des réponses. */
  const [tab, setTab] = useState<StatsMode | "table">("both");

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
        title={`Statistiques — ${data.form.title}`}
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
          { value: "numbers", label: "Chiffres", icon: <Hash className="h-4 w-4" /> },
          { value: "charts", label: "Diagrammes", icon: <BarChart3 className="h-4 w-4" /> },
          { value: "both", label: "Chiffres et diagrammes", icon: <LayoutList className="h-4 w-4" /> },
          { value: "table", label: "Réponses", icon: <Table2 className="h-4 w-4" />, count: n },
        ]}
      />
      {tab === "table" ? (
        <DataTable id={`form-resp-${id}`} data={data.responses} columns={columns} rowKey={(r) => r.id} exportName="reponses" quickFilters={["promotion"]} />
      ) : !n ? (
        <EmptyState icon={<BarChart3 className="h-5 w-5" />} title="Pas encore de réponse" description="Les statistiques apparaîtront ici dès les premières réponses, en temps réel." />
      ) : (
        <FormStats fields={data.fields} responses={data.responses} mode={tab} anonymous={data.form.is_anonymous} />
      )}
      <Link href="/dashboard/forms" className="mt-6 inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
        <ArrowLeft className="h-4 w-4" /> Tous les formulaires
      </Link>
    </>
  );
}
