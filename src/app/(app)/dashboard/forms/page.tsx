"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/lib/navigation";
import { BarChart2, ClipboardList, Clock, Plus, Users } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { PageHeader } from "@/components/ui/layout";
import { Tabs } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge, Progress } from "@/components/ui/feedback";
import { Modal } from "@/components/ui/overlay";
import { Field, Input, Select } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { useQuery } from "@/hooks/use-query";
import { useCourses } from "@/hooks/use-data";
import { api, navStart } from "@/lib/client";
import { countdown, fmtDateTime } from "@/lib/utils";
import { EXAM_STATUS } from "@/components/exam/shared";

type FormRow = {
  id: string;
  title: string;
  status: "draft" | "published" | "closed";
  opens_at: string | null;
  closes_at: string | null;
  audience: string;
  course_id: string | null;
  course_code: string | null;
  author_name: string | null;
  fields_count: number;
  responses_count: number;
  respondents_count: number;
  audience_count: number;
  created_at: string;
};

const AUD: Record<string, string> = { all: "Tout le monde", students: "Étudiants", teachers: "Enseignants", course: "Étudiants du cours" };

function FormsPage() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const [tab, setTab] = useState<"manage" | "respond">("manage");
  const courseFilter = params.get("course");
  const { data, loading } = useQuery<FormRow[]>(`/api/forms${courseFilter ? `?course_id=${courseFilter}` : ""}`, { live: ["forms"] });
  const { data: toFill } = useQuery<{ id: string; title: string; closes_at: string | null; my_responses: number; window: string }[]>("/api/forms?scope=respond", { live: ["forms"] });
  const { data: courses } = useCourses();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: "", course_id: courseFilter || "", audience: "students" });

  useEffect(() => {
    if (params.get("new")) setOpen(true);
  }, [params]);

  const create = async () => {
    try {
      const r = await api<{ id: string }>("/api/forms", { body: { title: f.title, course_id: f.course_id || null, audience: f.course_id ? "course" : f.audience } });
      router.push(`/dashboard/forms/${r.id}`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const columns: Column<FormRow>[] = [
    {
      id: "title",
      header: "Formulaire",
      icon: <ClipboardList />,
      hideable: false,
      minWidth: 260,
      accessor: (r) => r.title,
      cell: (r) => (
        <div>
          <div className="font-medium">{r.title}</div>
          <div className="text-xs text-muted">
            {r.fields_count} champ(s) · {r.author_name}
          </div>
        </div>
      ),
    },
    { id: "status", header: "Statut", accessor: (r) => EXAM_STATUS[r.status].label, filter: "select", cell: (r) => <Badge tone={EXAM_STATUS[r.status].tone} dot>{EXAM_STATUS[r.status].label}</Badge> },
    { id: "audience", header: "Destinataires", icon: <Users />, accessor: (r) => (r.course_code ? `${r.course_code}` : AUD[r.audience]), filter: "select" },
    {
      id: "closes",
      header: "Échéance",
      icon: <Clock />,
      accessor: (r) => r.closes_at,
      filter: "date",
      cell: (r) => (r.closes_at ? <span className="text-[13px]">{fmtDateTime(r.closes_at)} {new Date(r.closes_at) > new Date() && <span className="text-muted">({countdown(r.closes_at)})</span>}</span> : <span className="text-faint">—</span>),
    },
    {
      id: "rate",
      header: "Taux de réponse",
      accessor: (r) => (r.audience_count ? (r.respondents_count / r.audience_count) * 100 : 0),
      filter: "number",
      minWidth: 180,
      cell: (r) => (
        <div className="flex items-center gap-2">
          <Progress value={r.audience_count ? (r.respondents_count / r.audience_count) * 100 : 0} tone="green" className="w-24" />
          <span className="text-xs tabular text-muted">
            {r.respondents_count}/{r.audience_count}
          </span>
        </div>
      ),
    },
    { id: "responses", header: "Réponses", accessor: (r) => r.responses_count, filter: "number", align: "right", hidden: true },
  ];

  return (
    <>
      <PageHeader
        title="Formulaires"
        description="Créez des formulaires, suivez les réponses en temps réel et exportez le rapport."
        actions={
          <Button variant="primary" size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>
            Nouveau formulaire
          </Button>
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        className="mb-6"
        items={[
          { value: "manage", label: "Mes formulaires", count: data?.length },
          { value: "respond", label: "À remplir", count: toFill?.filter((x) => !x.my_responses && x.window === "open").length },
        ]}
      />
      {tab === "manage" ? (
        <DataTable
          id="forms"
          data={data}
          loading={loading}
          columns={columns}
          rowKey={(r) => r.id}
          quickFilters={["status", "audience"]}
          exportName="formulaires"
          onRowClick={(r) => {
          navStart();
          router.push(`/dashboard/forms/${r.id}`);
        }}
          rowActions={(r) => (
            <Link href={`/dashboard/forms/${r.id}/responses`}>
              <Button size="xs" variant="outline" icon={<BarChart2 className="h-3.5 w-3.5" />}>
                Statistiques
              </Button>
            </Link>
          )}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {(toFill || []).map((x) => (
            <Link key={x.id} href={`/forms/${x.id}`} className="card flex items-center justify-between p-4 hover:bg-subtle">
              <span className="font-medium">{x.title}</span>
              {x.my_responses ? <Badge tone="green">Répondu</Badge> : <Badge tone="amber">{x.closes_at ? countdown(x.closes_at) : "À remplir"}</Badge>}
            </Link>
          ))}
          {toFill && !toFill.length && <p className="text-sm text-muted">Aucun formulaire à remplir.</p>}
        </div>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Nouveau formulaire"
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Annuler</Button>
            <Button variant="primary" disabled={!f.title} onClick={create}>
              Créer
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Titre">
            <Input autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="ex. Fiche de renseignements 2026-2027" />
          </Field>
          <Field label="Cours (optionnel)">
            <Select value={f.course_id} onChange={(e) => setF({ ...f, course_id: e.target.value })}>
              <option value="">— Formulaire général —</option>
              {(courses || []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
            </Select>
          </Field>
          {!f.course_id && (
            <Field label="Destinataires">
              <Select value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}>
                <option value="students">Tous les étudiants</option>
                <option value="teachers">Tous les enseignants</option>
                <option value="all">Tout le monde</option>
              </Select>
            </Field>
          )}
        </div>
      </Modal>
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <FormsPage />
    </Suspense>
  );
}
