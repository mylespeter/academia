"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Download, Eye, Lock, Trash2, Upload, Users, Globe, GraduationCap } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { PageHeader } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/feedback";
import { useConfirm } from "@/components/ui/overlay";
import { useToast } from "@/components/ui/toast";
import { FileIcon, UploadModal, type Doc } from "@/components/documents-panel";
import { useQuery } from "@/hooks/use-query";
import { useCourses } from "@/hooks/use-data";
import { useUser } from "@/components/shell/app-shell";
import { api } from "@/lib/client";
import { fileSize, fmtDate } from "@/lib/utils";

const VIS: Record<string, { label: string; icon: React.ReactNode; tone: "green" | "blue" | "gray" | "navy" }> = {
  public: { label: "Public", icon: <Globe className="h-3 w-3" />, tone: "green" },
  course: { label: "Étudiants du cours", icon: <GraduationCap className="h-3 w-3" />, tone: "blue" },
  staff: { label: "Enseignants", icon: <Users className="h-3 w-3" />, tone: "navy" },
  private: { label: "Privé", icon: <Lock className="h-3 w-3" />, tone: "gray" },
};

function DocumentsPage() {
  const me = useUser();
  const params = useSearchParams();
  const toast = useToast();
  const confirm = useConfirm();
  const course = params.get("course");
  const { data, loading, refetch } = useQuery<Doc[]>(`/api/documents${course ? `?course_id=${course}` : ""}`, { live: ["documents"] });
  const { data: courses } = useCourses();
  const [open, setOpen] = useState(false);

  const columns: Column<Doc>[] = [
    {
      id: "title",
      header: "Document",
      hideable: false,
      minWidth: 280,
      accessor: (d) => d.title,
      cell: (d) => (
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-accent-soft text-accent">
            <FileIcon mime={d.mime_type} className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="truncate font-medium">{d.title}</div>
            <div className="truncate text-xs text-muted">{d.description || d.file_name}</div>
          </div>
        </div>
      ),
    },
    { id: "course", header: "Cours / test", accessor: (d) => d.course_code || (d.exam_title ? `Test : ${d.exam_title}` : "Général"), filter: "select" },
    {
      id: "visibility",
      header: "Visibilité",
      accessor: (d) => VIS[d.visibility]?.label,
      filter: "select",
      cell: (d) => (
        <Badge tone={VIS[d.visibility]?.tone ?? "gray"}>
          {VIS[d.visibility]?.icon} {VIS[d.visibility]?.label}
        </Badge>
      ),
    },
    { id: "owner", header: "Ajouté par", accessor: (d) => d.owner_name, filter: "select" },
    { id: "type", header: "Type", accessor: (d) => d.mime_type?.split("/")[1]?.split(".").pop() ?? "—", filter: "select", hidden: true },
    { id: "size", header: "Taille", accessor: (d) => d.size_bytes, filter: "number", align: "right", cell: (d) => fileSize(d.size_bytes) },
    { id: "date", header: "Date", accessor: (d) => d.created_at, filter: "date", cell: (d) => fmtDate(d.created_at) },
  ];

  const canDelete = (d: Doc) => me.role === "admin" || d.owner_id === me.id || (!!d.course_id && (courses || []).some((c) => c.id === d.course_id));

  return (
    <>
      <PageHeader
        title="Documents"
        count={data?.length}
        description="Supports de cours, sujets d'examen, documents administratifs — stockés de manière sécurisée."
        actions={
          <Button variant="primary" size="sm" icon={<Upload className="h-4 w-4" />} onClick={() => setOpen(true)}>
            Ajouter
          </Button>
        }
      />
      <DataTable
        id="documents"
        data={data}
        loading={loading}
        columns={columns}
        rowKey={(d) => d.id}
        quickFilters={["course", "visibility"]}
        exportName="documents"
        rowActions={(d) => (
          <>
            <a href={`/api/documents/${d.id}/download?inline=1`} target="_blank" rel="noreferrer">
              <Button size="xs" variant="ghost" icon={<Eye className="h-3.5 w-3.5" />} />
            </a>
            <a href={`/api/documents/${d.id}/download`}>
              <Button size="xs" variant="outline" icon={<Download className="h-3.5 w-3.5" />}>
                Télécharger
              </Button>
            </a>
          </>
        )}
        batchActions={(sel, clear) => (
          <Button
            size="sm"
            variant="ghost"
            className="text-red-600"
            icon={<Trash2 className="h-4 w-4" />}
            onClick={async () => {
              const ok = sel.filter(canDelete);
              if (!(await confirm({ title: `Supprimer ${ok.length} document(s) ?`, danger: true, confirmLabel: "Supprimer" }))) return;
              for (const d of ok) await api(`/api/documents/${d.id}`, { method: "DELETE" }).catch((e) => toast.error(e.message));
              clear();
              refetch();
            }}
          >
            Supprimer
          </Button>
        )}
      />
      <UploadModal open={open} onClose={() => setOpen(false)} onDone={refetch} courseId={course} courses={courses} allowPublic={me.role === "admin"} />
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <DocumentsPage />
    </Suspense>
  );
}
