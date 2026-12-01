"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/lib/navigation";
import { BookOpen, CalendarClock, Clock, ListChecks, Plus, Radio, ShieldCheck, Timer, Users } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { PageHeader } from "@/components/ui/layout";
import { Tabs } from "@/components/ui/tabs";
import { AntiCheatPanel, activeRules, type AntiCheat } from "@/components/exam/anti-cheat";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/feedback";
import { Modal } from "@/components/ui/overlay";
import { Field, Input, Select } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { useQuery } from "@/hooks/use-query";
import { useCourses } from "@/hooks/use-data";
import { api, navStart } from "@/lib/client";
import { fmtDateTime, fmtScore } from "@/lib/utils";
import { EXAM_STATUS, type ExamRow } from "@/components/exam/shared";

function ExamsPage() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const courseFilter = params.get("course");
  const { data, loading } = useQuery<ExamRow[]>(`/api/exams${courseFilter ? `?course_id=${courseFilter}` : ""}`, { live: ["exams", "attempts"] });
  const { data: courses } = useCourses();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ course_id: courseFilter || "", title: "", duration: "" });
  const [ac, setAc] = useState<AntiCheat>({ max_violations: 0, camera_interval_sec: 60 });
  const [step, setStep] = useState<"general" | "anticheat">("general");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (params.get("new")) setOpen(true);
  }, [params]);
  useEffect(() => {
    if (!f.course_id && courses?.length) setF((x) => ({ ...x, course_id: courses[0].id }));
  }, [courses, f.course_id]);

  const create = async () => {
    setBusy(true);
    try {
      const r = await api<{ id: string }>("/api/exams", {
        body: { course_id: f.course_id, title: f.title, duration_minutes: f.duration ? Number(f.duration) : null, settings: ac },
      });
      router.push(`/dashboard/exams/${r.id}`);
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  };

  const columns: Column<ExamRow>[] = [
    {
      id: "title",
      header: "Test en ligne",
      icon: <ListChecks />,
      hideable: false,
      minWidth: 260,
      accessor: (e) => e.title,
      cell: (e) => (
        <div className="flex items-center gap-3">
          <span className="h-8 w-1 rounded-full" style={{ background: e.course_color }} />
          <div className="min-w-0">
            <div className="truncate font-medium">{e.title}</div>
            <div className="truncate text-xs text-muted">
              {e.questions_count} question(s) · {fmtScore(e.total_points)} pts {e.assessment_label && `· → ${e.assessment_label}`}
            </div>
          </div>
        </div>
      ),
    },
    { id: "course", header: "Cours", icon: <BookOpen />, accessor: (e) => e.course_code, filter: "select", cell: (e) => <span className="font-mono text-[13px]">{e.course_code}</span> },
    {
      id: "status",
      header: "Statut",
      accessor: (e) => EXAM_STATUS[e.status].label,
      filter: "select",
      cell: (e) => (
        <div className="flex items-center gap-1.5">
          <Badge tone={EXAM_STATUS[e.status].tone} dot>
            {EXAM_STATUS[e.status].label}
          </Badge>
          {e.live_count > 0 && (
            <Badge tone="red">
              <Radio className="h-3 w-3" /> {e.live_count} en cours
            </Badge>
          )}
        </div>
      ),
    },
    { id: "starts", header: "Ouverture", icon: <CalendarClock />, accessor: (e) => e.starts_at, filter: "date", cell: (e) => <span className="text-[13px]">{e.starts_at ? fmtDateTime(e.starts_at) : "Immédiate"}</span> },
    { id: "ends", header: "Fermeture", icon: <Clock />, accessor: (e) => e.ends_at, filter: "date", cell: (e) => <span className="text-[13px]">{e.ends_at ? fmtDateTime(e.ends_at) : "—"}</span> },
    { id: "duration", header: "Durée", icon: <Timer />, accessor: (e) => e.duration_minutes, filter: "number", align: "right", cell: (e) => (e.duration_minutes ? `${e.duration_minutes} min` : "Libre") },
    { id: "attempts", header: "Copies", icon: <Users />, accessor: (e) => e.attempts_count, filter: "number", align: "right", cell: (e) => `${e.attempts_count}/${e.students_count}` },
    {
      id: "anticheat",
      header: "Anti-triche",
      accessor: (e) => activeRules((e.settings || {}) as AntiCheat),
      filter: "number",
      align: "center",
      cell: (e) => {
        const n = activeRules((e.settings || {}) as AntiCheat);
        return n ? (
          <Badge tone="green">
            <ShieldCheck className="h-3 w-3" /> {n}
          </Badge>
        ) : (
          <span className="text-faint">—</span>
        );
      },
    },
    { id: "pending", header: "À corriger", accessor: (e) => e.pending_count, filter: "number", align: "right", cell: (e) => (e.pending_count ? <Badge tone="amber">{e.pending_count}</Badge> : <span className="text-faint">0</span>) },
    { id: "avg", header: "Moyenne", accessor: (e) => e.avg_pct, filter: "number", align: "right", cell: (e) => (e.avg_pct != null ? `${fmtScore(e.avg_pct, 1)} %` : "—") },
  ];

  return (
    <>
      <PageHeader
        title="Tests en ligne"
        count={data?.length}
        description="QCM, questions ouvertes, dépôt de fichiers, chronométrage et surveillance anti-triche."
        actions={
          <Button variant="primary" size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>
            Nouveau test
          </Button>
        }
      />
      <DataTable
        id="exams"
        data={data}
        loading={loading}
        columns={columns}
        rowKey={(e) => e.id}
        quickFilters={["course", "status"]}
        exportName="tests-en-ligne"
        onRowClick={(e) => {
          navStart();
          router.push(`/dashboard/exams/${e.id}`);
        }}
      />
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="lg"
        title="Nouveau test"
        description="Vous pourrez tout modifier ensuite dans les onglets du test."
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Annuler</Button>
            <Button variant="primary" loading={busy} disabled={!f.title || !f.course_id} onClick={create}>
              Créer et ajouter des questions
            </Button>
          </>
        }
      >
        <Tabs
          value={step}
          onChange={setStep}
          className="mb-4"
          items={[
            { value: "general", label: "Informations", icon: <ListChecks /> },
            { value: "anticheat", label: "Anti-triche", icon: <ShieldCheck />, count: activeRules(ac) },
          ]}
        />
        {step === "general" ? (
          <div className="space-y-4">
            <Field label="Cours">
              <Select value={f.course_id} onChange={(e) => setF({ ...f, course_id: e.target.value })}>
                {(courses || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Titre">
              <Input autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="ex. Interrogation N°2 — Chapitre 3" />
            </Field>
            <Field label="Durée (minutes)" hint="Chronomètre par étudiant — vide = sans limite">
              <Input type="number" min={1} value={f.duration} onChange={(e) => setF({ ...f, duration: e.target.value })} className="w-40" />
            </Field>
            <button onClick={() => setStep("anticheat")} className="inline-flex items-center gap-1.5 text-sm text-accent hover:underline">
              <ShieldCheck className="h-4 w-4" /> Configurer l&apos;anti-triche ({activeRules(ac) ? `${activeRules(ac)} règle(s)` : "désactivé"})
            </button>
          </div>
        ) : (
          <AntiCheatPanel value={ac} onChange={setAc} compact />
        )}
      </Modal>
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <ExamsPage />
    </Suspense>
  );
}
