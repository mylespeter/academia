"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/lib/navigation";
import { BookOpen, Calendar, GraduationCap, Hash, Layers, Plus, Users, UserCog } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { PageHeader } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Avatar, Badge } from "@/components/ui/feedback";
import { CourseModal } from "@/components/course-modal";
import { useCourses, type Course } from "@/hooks/use-data";
import { useConfirm } from "@/components/ui/overlay";
import { useToast } from "@/components/ui/toast";
import { useUser } from "@/components/shell/app-shell";
import { api, navStart } from "@/lib/client";

function CoursesPage() {
  const router = useRouter();
  const params = useSearchParams();
  const me = useUser();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, refetch } = useCourses();
  const [modal, setModal] = useState(false);

  useEffect(() => {
    if (params.get("new")) setModal(true);
  }, [params]);

  const columns: Column<Course>[] = [
    {
      id: "name",
      header: "Cours",
      icon: <BookOpen />,
      hideable: false,
      minWidth: 280,
      accessor: (c) => `${c.code} ${c.name}`,
      exportValue: (c) => c.name,
      cell: (c) => (
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-xs font-bold text-white" style={{ background: c.color }}>
            {c.code.slice(0, 3)}
          </span>
          <div className="min-w-0">
            <div className="truncate font-medium">{c.name}</div>
            <div className="truncate text-xs text-muted">{c.description || "—"}</div>
          </div>
        </div>
      ),
    },
    { id: "code", header: "Code", icon: <Hash />, accessor: (c) => c.code, filter: "text", cell: (c) => <span className="font-mono text-[13px]">{c.code}</span> },
    {
      id: "teachers",
      header: "Enseignant(s)",
      icon: <UserCog />,
      accessor: (c) => c.teachers.map((t) => t.name),
      filter: "select",
      cell: (c) =>
        c.teachers.length ? (
          <div className="flex items-center gap-2">
            <div className="flex -space-x-2">
              {c.teachers.slice(0, 3).map((t) => (
                <Avatar key={t.id} name={t.name} size={26} />
              ))}
            </div>
            <span className="truncate text-[13px]">{c.teachers.map((t) => t.name).join(", ")}</span>
          </div>
        ) : (
          <Badge tone="amber">Non assigné</Badge>
        ),
    },
    { id: "promotion", header: "Promotion", icon: <GraduationCap />, accessor: (c) => c.promotion, filter: "select" },
    { id: "students", header: "Étudiants", icon: <Users />, accessor: (c) => c.students_count, filter: "number", align: "right" },
    { id: "assessments", header: "Évaluations", icon: <Layers />, accessor: (c) => c.assessments_count ?? 0, filter: "number", align: "right" },
    { id: "credits", header: "Crédits", accessor: (c) => c.credits, filter: "number", align: "right" },
    { id: "semester", header: "Semestre", icon: <Calendar />, accessor: (c) => c.semester, filter: "select" },
    { id: "year", header: "Année", accessor: (c) => c.academic_year, filter: "select", hidden: true },
    { id: "active", header: "Statut", accessor: (c) => (c.is_active ? "Actif" : "Archivé"), filter: "select", cell: (c) => <Badge tone={c.is_active ? "green" : "gray"} dot>{c.is_active ? "Actif" : "Archivé"}</Badge> },
  ];

  return (
    <>
      <PageHeader
        title="Cours"
        count={data?.length}
        description={me.role === "admin" ? "Tous les cours de l'établissement." : "Les cours dont vous êtes titulaire."}
        actions={
          <Button variant="primary" size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setModal(true)}>
            Nouveau cours
          </Button>
        }
      />
      <DataTable
        id="courses"
        data={data}
        loading={loading}
        columns={columns}
        rowKey={(c) => c.id}
        quickFilters={["teachers", "promotion", "semester"]}
        exportName="cours"
        onRowClick={(c) => {
          navStart();
          router.push(`/dashboard/courses/${c.id}`);
        }}
        listItem={(c) => (
          <div>
            <div className="mb-3 h-1.5 w-12 rounded-full" style={{ background: c.color }} />
            <div className="font-mono text-xs text-muted">{c.code}</div>
            <div className="font-semibold">{c.name}</div>
            <div className="mt-3 flex gap-4 text-xs text-muted">
              <span className="inline-flex items-center gap-1">
                <Users className="h-3.5 w-3.5" /> {c.students_count}
              </span>
              <span className="inline-flex items-center gap-1">
                <Layers className="h-3.5 w-3.5" /> {c.assessments_count ?? 0}
              </span>
            </div>
          </div>
        )}
        batchActions={
          me.role === "admin"
            ? (sel, clear) => (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-red-600"
                  onClick={async () => {
                    if (!(await confirm({ title: `Supprimer ${sel.length} cours ?`, message: "Les évaluations, cotes, examens et documents liés seront supprimés.", danger: true, confirmLabel: "Supprimer" }))) return;
                    for (const c of sel) await api(`/api/courses/${c.id}`, { method: "DELETE" }).catch((e) => toast.error(e.message));
                    toast.success("Cours supprimés");
                    clear();
                    refetch();
                  }}
                >
                  Supprimer
                </Button>
              )
            : undefined
        }
      />
      <CourseModal
        open={modal}
        onClose={() => {
          setModal(false);
          if (params.get("new")) router.replace("/dashboard/courses");
        }}
        onSaved={(id) => router.push(`/dashboard/courses/${id}`)}
      />
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <CoursesPage />
    </Suspense>
  );
}
