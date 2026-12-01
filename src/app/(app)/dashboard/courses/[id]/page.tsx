"use client";

import { use, useMemo, useState } from "react";
import Link from "next/link";
import {
  ClipboardList,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Layers,
  ListChecks,
  Pencil,
  PenLine,
  Plus,
  Settings2,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { Card, CardHeader, Kpis, PageHeader } from "@/components/ui/layout";
import { Tabs } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Avatar, Badge, Progress, PageLoader, Loader, LoadingValue } from "@/components/ui/feedback";
import { Modal, useConfirm } from "@/components/ui/overlay";
import { Select } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { CourseModal } from "@/components/course-modal";
import { useDisabledFeatures } from "@/components/shell/app-shell";
import { featureOfPath } from "@/lib/features-shared";
import { CourseDocuments } from "@/components/course-documents";
import { AssessmentModal } from "@/components/assessment-modal";
import { useQuery } from "@/hooks/use-query";
import { useAssessments, type Assessment, type Course, type UserRow } from "@/hooks/use-data";
import { useIsOnline } from "@/components/realtime-provider";
import { api } from "@/lib/client";
import { fmtDate, fmtScore, pct, scoreTone } from "@/lib/utils";

type Student = UserRow & { total_score: number; total_max: number; graded_count: number; enrolled_at: string };

export default function CourseDetail({ params }: { params: Promise<{ id: string }> }) {
  const off = useDisabledFeatures();
  const { id } = use(params);
  const toast = useToast();
  const confirm = useConfirm();
  const isOnline = useIsOnline();
  const [tab, setTab] = useState<"overview" | "students" | "assessments" | "documents">("overview");
  const { data: course, refetch: refetchCourse } = useQuery<Course>(`/api/courses/${id}`, { live: ["courses"], when: (s) => !s.ids || s.ids.includes(id) });
  const { data: students, loading: ls, refetch: refetchStudents } = useQuery<Student[]>(`/api/courses/${id}/students`, {
    live: ["courses", "grades"],
    when: (s) => !s.course_id || s.course_id === id,
  });
  const { data: assessments, refetch: refetchAssessments } = useAssessments(id);
  const [edit, setEdit] = useState(false);
  const [enroll, setEnroll] = useState(false);
  const [aModal, setAModal] = useState<{ open: boolean; a: Assessment | null }>({ open: false, a: null });

  const unenroll = async (ids: string[]) => {
    if (!(await confirm({ title: `Désinscrire ${ids.length} étudiant(s) ?`, message: "Leurs cotes pour ce cours seront conservées mais ne seront plus visibles dans la fiche.", danger: true }))) return;
    await api(`/api/courses/${id}/students`, { method: "DELETE", body: { student_ids: ids } });
    toast.success("Étudiant(s) désinscrit(s)");
    refetchStudents();
  };

  const studentCols: Column<Student>[] = useMemo(
    () => [
      {
        id: "name",
        header: "Étudiant",
        hideable: false,
        minWidth: 240,
        accessor: (s) => s.full_name,
        cell: (s) => (
          <div className="flex items-center gap-3">
            <Avatar name={s.full_name} src={s.avatar_url} size={32} online={isOnline(s.id, s.last_seen_at)} />
            <div className="min-w-0">
              <div className="truncate font-medium">{s.full_name}</div>
              <div className="truncate text-xs text-muted">{s.email || `@${s.username}`}</div>
            </div>
          </div>
        ),
      },
      { id: "matricule", header: "Matricule", accessor: (s) => s.matricule, filter: "text" },
      { id: "promotion", header: "Promotion", accessor: (s) => s.promotion, filter: "select" },
      { id: "graded", header: "Cotes saisies", accessor: (s) => s.graded_count, filter: "number", align: "right", cell: (s) => `${s.graded_count} / ${assessments?.length ?? 0}` },
      {
        id: "total",
        header: "Total",
        accessor: (s) => (s.total_max ? (s.total_score / s.total_max) * 100 : null),
        filter: "number",
        align: "right",
        cell: (s) =>
          s.total_max ? (
            <span className={scoreTone(pct(s.total_score, s.total_max))}>
              <b className="tabular">{fmtScore(s.total_score)}</b>
              <span className="text-xs text-muted"> / {fmtScore(s.total_max)}</span>
            </span>
          ) : (
            <span className="text-faint">—</span>
          ),
        exportValue: (s) => (s.total_max ? `${s.total_score}/${s.total_max}` : ""),
      },
      { id: "enrolled", header: "Inscrit le", accessor: (s) => s.enrolled_at, filter: "date", cell: (s) => fmtDate(s.enrolled_at), hidden: true },
    ],
    [assessments?.length, isOnline]
  );

  if (!course)
    return (
      <PageLoader label="Chargement du cours…" />
    );

  const avgPct = (() => {
    const s = (students || []).filter((x) => x.total_max);
    if (!s.length) return null;
    return s.reduce((a, x) => a + (x.total_score / x.total_max) * 100, 0) / s.length;
  })();

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            <span className="h-8 w-1.5 rounded-full" style={{ background: course.color }} />
            {course.name}
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{course.code}</span>
            {course.promotion && <Badge tone="blue">{course.promotion}</Badge>}
            {course.semester && <Badge>{course.semester}</Badge>}
            {course.credits != null && <Badge tone="gray">{course.credits} crédits</Badge>}
            {!course.is_active && <Badge tone="amber">Archivé</Badge>}
          </span>
        }
        actions={
          <>
            <Link href={`/dashboard/grades?course=${id}`}>
              <Button size="sm" variant="primary" icon={<PenLine className="h-4 w-4" />}>
                Saisir des cotes
              </Button>
            </Link>
            <Link href={`/dashboard/grades/sheet?course=${id}`}>
              <Button size="sm" icon={<FileSpreadsheet className="h-4 w-4" />}>
                Fiche de cotation
              </Button>
            </Link>
            <Button size="sm" icon={<Settings2 className="h-4 w-4" />} onClick={() => setEdit(true)}>
              Configurer
            </Button>
          </>
        }
      />

      <Tabs
        value={tab}
        onChange={setTab}
        className="mb-6"
        items={[
          { value: "overview", label: "Aperçu" },
          { value: "students", label: "Étudiants", count: students?.length },
          { value: "assessments", label: "Évaluations", count: assessments?.length },
          ...(off.includes("documents") ? [] : [{ value: "documents" as const, label: "Documents" }]),
        ]}
      />

      {tab === "documents" && !off.includes("documents") && <CourseDocuments courseId={id} />}

      {tab === "overview" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <Kpis
              items={[
                { label: "Étudiants inscrits", value: students?.length ?? "—", icon: <Users /> },
                { label: "Évaluations", value: assessments?.length ?? "—", icon: <Layers /> },
                { label: "Moyenne générale", value: avgPct != null ? `${fmtScore(avgPct, 1)} %` : "—", tone: avgPct == null ? "default" : avgPct >= 50 ? "green" : "red" },
              ]}
            />
            <Card>
              <CardHeader title="Description" action={<Button size="xs" variant="ghost" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEdit(true)}>Modifier</Button>} />
              <div className="whitespace-pre-wrap p-5 text-sm leading-relaxed text-muted">{course.description || "Aucune description. Ajoutez les objectifs, le contenu et les modalités d'évaluation."}</div>
            </Card>
            <Card>
              <CardHeader title="Progression des évaluations" icon={<Layers />} />
              <div className="divide-y divide-line">
                {(assessments || []).map((a) => {
                  const done = students?.length ? (a.graded_count / students.length) * 100 : 0;
                  return (
                    <div key={a.id} className="flex items-center gap-4 px-5 py-3">
                      <span className="h-2 w-2 rounded-full" style={{ background: a.category_color }} />
                      <div className="w-48 min-w-0">
                        <div className="truncate text-sm font-medium">{a.label}</div>
                        <div className="text-xs text-muted">/{a.max_score} · coef. {a.weight}</div>
                      </div>
                      <Progress value={done} tone={done >= 100 ? "green" : "blue"} className="flex-1" />
                      <span className="w-20 text-right text-xs text-muted tabular">
                        {a.graded_count}/<LoadingValue loading={!students} size="xs">{students?.length ?? 0}</LoadingValue>
                      </span>
                      <span className="w-20 text-right text-sm tabular">{a.avg_score != null ? `⌀ ${fmtScore(a.avg_score)}` : "—"}</span>
                    </div>
                  );
                })}
                {!assessments ? (
                  <Loader label="Chargement des évaluations…" size="md" className="py-8" />
                ) : (
                  !assessments.length && <p className="px-5 py-8 text-center text-sm text-muted">Aucune évaluation pour l&apos;instant.</p>
                )}
              </div>
            </Card>
          </div>
          <div className="space-y-6">
            <Card>
              <CardHeader title="Enseignant(s)" />
              <div className="space-y-3 p-5">
                {course.teachers.map((t) => (
                  <div key={t.id} className="flex items-center gap-3">
                    <Avatar name={t.name} size={36} />
                    <div className="min-w-0 text-sm">
                      <div className="font-medium">{t.title ? `${t.title} ` : ""}{t.name}</div>
                      <div className="truncate text-xs text-muted">{t.email}</div>
                    </div>
                  </div>
                ))}
                {!course.teachers.length && <p className="text-sm text-muted">Aucun enseignant assigné.</p>}
              </div>
            </Card>
            <Card>
              <CardHeader title="Raccourcis" />
              <div className="grid gap-1 p-2">
                {[
                  { href: `/dashboard/exams?course=${id}`, icon: <ListChecks className="h-4 w-4" />, label: "Tests en ligne" },
                  { href: `/dashboard/forms?course=${id}`, icon: <ClipboardList className="h-4 w-4" />, label: "Formulaires" },
                  { href: `/dashboard/documents?course=${id}`, icon: <FileText className="h-4 w-4" />, label: "Documents" },
                ].filter((l) => { const f = featureOfPath(l.href.split("?")[0]); return !(f && off.includes(f)); }).map((l) => (
                  <Link key={l.href} href={l.href} className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-hover">
                    <span className="text-muted">{l.icon}</span>
                    {l.label}
                  </Link>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === "students" && (
        <DataTable
          id="course-students"
          data={students}
          loading={ls}
          columns={studentCols}
          rowKey={(s) => s.id}
          quickFilters={["promotion"]}
          exportName={`etudiants-${course.code}`}
          toolbar={
            <Button size="sm" variant="primary" icon={<UserPlus className="h-4 w-4" />} onClick={() => setEnroll(true)}>
              Inscrire
            </Button>
          }
          rowActions={(s) => (
            <Button size="xs" variant="ghost" icon={<UserMinus className="h-3.5 w-3.5" />} onClick={() => unenroll([s.id])}>
              Retirer
            </Button>
          )}
          batchActions={(sel) => (
            <Button size="sm" variant="ghost" className="text-red-600" icon={<UserMinus className="h-4 w-4" />} onClick={() => unenroll(sel.map((s) => s.id))}>
              Désinscrire
            </Button>
          )}
        />
      )}

      {tab === "assessments" && (
        <AssessmentsTab
          courseId={id}
          assessments={assessments}
          studentsCount={students?.length ?? 0}
          onNew={() => setAModal({ open: true, a: null })}
          onEdit={(a) => setAModal({ open: true, a })}
          refetch={refetchAssessments}
        />
      )}

      <CourseModal open={edit} onClose={() => setEdit(false)} course={course} onSaved={() => refetchCourse()} />
      <EnrollModal open={enroll} onClose={() => setEnroll(false)} courseId={id} onDone={refetchStudents} />
      <AssessmentModal open={aModal.open} onClose={() => setAModal({ open: false, a: null })} courseId={id} existing={assessments || []} assessment={aModal.a} onSaved={() => refetchAssessments()} />
    </>
  );
}

function AssessmentsTab({
  courseId,
  assessments,
  studentsCount,
  onNew,
  onEdit,
  refetch,
}: {
  courseId: string;
  assessments: Assessment[] | undefined;
  studentsCount: number;
  onNew: () => void;
  onEdit: (a: Assessment) => void;
  refetch: () => void;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const columns: Column<Assessment>[] = [
    {
      id: "label",
      header: "Évaluation",
      hideable: false,
      accessor: (a) => a.label,
      cell: (a) => (
        <div className="flex items-center gap-2.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: a.category_color }} />
          <span className="font-medium">{a.label}</span>
          {a.exam_id && <Badge tone="purple">Test en ligne</Badge>}
        </div>
      ),
    },
    { id: "category", header: "Type", accessor: (a) => a.category_name, filter: "select" },
    { id: "max", header: "Maxima", accessor: (a) => Number(a.max_score), filter: "number", align: "right", cell: (a) => `/${a.max_score}` },
    { id: "weight", header: "Coef.", accessor: (a) => Number(a.weight), filter: "number", align: "right" },
    { id: "date", header: "Date", accessor: (a) => a.held_on, filter: "date", cell: (a) => fmtDate(a.held_on) },
    { id: "graded", header: "Saisies", accessor: (a) => a.graded_count, filter: "number", align: "right", cell: (a) => `${a.graded_count}/${studentsCount}` },
    { id: "avg", header: "Moyenne", accessor: (a) => a.avg_score, filter: "number", align: "right", cell: (a) => (a.avg_score != null ? fmtScore(a.avg_score) : "—") },
    {
      id: "published",
      header: "Visibilité",
      accessor: (a) => (a.is_published ? "Publiée" : "Masquée"),
      filter: "select",
      cell: (a) => (a.is_published ? <Badge tone="green" dot>Publiée</Badge> : <Badge tone="gray" dot>Masquée</Badge>),
    },
  ];
  const setPublished = async (ids: string[], v: boolean) => {
    for (const i of ids) await api(`/api/assessments/${i}`, { method: "PATCH", body: { is_published: v } });
    toast.success(v ? "Cotes publiées" : "Cotes masquées");
    refetch();
  };
  return (
    <DataTable
      id="course-assessments"
      data={assessments}
      columns={columns}
      rowKey={(a) => a.id}
      quickFilters={["category", "published"]}
      exportName="evaluations"
      onRowClick={onEdit}
      toolbar={
        <Button size="sm" variant="primary" icon={<Plus className="h-4 w-4" />} onClick={onNew}>
          Nouvelle évaluation
        </Button>
      }
      rowActions={(a) => (
        <>
          <Link href={`/dashboard/grades?course=${courseId}&assessment=${a.id}`}>
            <Button size="xs" variant="outline" icon={<PenLine className="h-3.5 w-3.5" />}>
              Coter
            </Button>
          </Link>
          <Button
            size="xs"
            variant="ghost"
            icon={<Trash2 className="h-3.5 w-3.5" />}
            onClick={async () => {
              if (await confirm({ title: `Supprimer « ${a.label} » ?`, message: `Les ${a.graded_count} cote(s) saisie(s) seront supprimées.`, danger: true, confirmLabel: "Supprimer" })) {
                await api(`/api/assessments/${a.id}`, { method: "DELETE" }).catch((e) => toast.error(e.message));
                refetch();
              }
            }}
          />
        </>
      )}
      batchActions={(sel) => (
        <>
          <Button size="sm" variant="ghost" icon={<Eye className="h-4 w-4" />} onClick={() => setPublished(sel.map((a) => a.id), true)}>
            Publier
          </Button>
          <Button size="sm" variant="ghost" icon={<EyeOff className="h-4 w-4" />} onClick={() => setPublished(sel.map((a) => a.id), false)}>
            Masquer
          </Button>
        </>
      )}
    />
  );
}

function EnrollModal({ open, onClose, courseId, onDone }: { open: boolean; onClose: () => void; courseId: string; onDone: () => void }) {
  const toast = useToast();
  const { data, refetch } = useQuery<UserRow[]>(open ? `/api/users?role=student&course_id=${courseId}` : null);
  const [promo, setPromo] = useState("");
  const candidates = (data || []).filter((u) => !u.enrolled && u.is_active);
  const promotions = [...new Set((data || []).map((u) => u.promotion).filter(Boolean))] as string[];

  const add = async (body: Record<string, unknown>) => {
    try {
      const r = await api<{ added: number }>(`/api/courses/${courseId}/students`, { body });
      toast.success(`${r.added} étudiant(s) inscrit(s)`);
      refetch();
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <Modal open={open} onClose={onClose} size="full" title="Inscrire des étudiants" description="Sélectionnez les étudiants à inscrire, ou inscrivez toute une promotion.">
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-subtle p-3">
        <span className="text-sm font-medium">Inscrire toute une promotion :</span>
        <div className="w-60">
          <Select value={promo} onChange={(e) => setPromo(e.target.value)}>
            <option value="">Choisir…</option>
            {promotions.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Select>
        </div>
        <Button size="sm" variant="accent" disabled={!promo} onClick={() => add({ promotion: promo })}>
          Inscrire la promotion
        </Button>
      </div>
      <DataTable
        id="enroll-candidates"
        data={data ? candidates : undefined}
        loading={!data}
        columns={[
          { id: "name", header: "Nom complet", accessor: (u) => u.full_name, hideable: false, cell: (u) => <div className="flex items-center gap-2"><Avatar name={u.full_name} src={u.avatar_url} size={26} /> {u.full_name}</div> },
          { id: "matricule", header: "Matricule", accessor: (u) => u.matricule, filter: "text" },
          { id: "promotion", header: "Promotion", accessor: (u) => u.promotion, filter: "select" },
          { id: "email", header: "E-mail", accessor: (u) => u.email, filter: "text" },
        ]}
        rowKey={(u) => u.id}
        quickFilters={["promotion"]}
        maxHeight="50vh"
        exportName="candidats"
        batchActions={(sel, clear) => (
          <Button
            size="sm"
            variant="primary"
            icon={<UserPlus className="h-4 w-4" />}
            onClick={async () => {
              await add({ student_ids: sel.map((s) => s.id) });
              clear();
            }}
          >
            Inscrire ({sel.length})
          </Button>
        )}
      />
    </Modal>
  );
}
