"use client";

import { Download } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { PageHeader } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/feedback";
import { FileIcon, type Doc } from "@/components/documents-panel";
import { useQuery } from "@/hooks/use-query";
import { useUser } from "@/components/shell/app-shell";
import { fileSize, fmtDate } from "@/lib/utils";

export default function StudentDocuments() {
  const me = useUser();
  // Étudiants : uniquement les documents partagés par les enseignants (pas d'ajout)
  const { data, loading } = useQuery<Doc[]>("/api/documents", { live: ["documents"] });
  const rows = (data || []).filter((d) => d.owner_id !== me.id);

  const columns: Column<Doc>[] = [
    {
      id: "title",
      header: "Document",
      hideable: false,
      minWidth: 260,
      accessor: (d) => d.title,
      cell: (d) => (
        <div className="flex items-center gap-3">
          <FileIcon name={d.file_name} mime={d.mime_type} size={38} />
          <div className="min-w-0">
            <div className="truncate font-medium">{d.title}</div>
            <div className="truncate text-xs text-muted">{d.description || d.file_name}</div>
          </div>
        </div>
      ),
    },
    { id: "course", header: "Cours", accessor: (d) => d.course_code || (d.exam_title ? "Test en ligne" : "Général"), filter: "select" },
    { id: "source", header: "Source", accessor: (d) => (d.exam_title ? `Test : ${d.exam_title}` : d.owner_name), filter: "select", cell: (d) => (d.exam_title ? <Badge tone="purple">{d.exam_title}</Badge> : <span>{d.owner_name}</span>) },
    { id: "size", header: "Taille", accessor: (d) => d.size_bytes, align: "right", cell: (d) => fileSize(d.size_bytes) },
    { id: "date", header: "Ajouté le", accessor: (d) => d.created_at, filter: "date", cell: (d) => fmtDate(d.created_at) },
  ];

  return (
    <>
      <PageHeader title="Documents" description="Supports de cours partagés par vos enseignants, à télécharger." />
      <DataTable
        id="student-docs"
        data={rows}
        loading={loading}
        columns={columns}
        rowKey={(d) => d.id}
        emptyTitle="Aucun document"
        emptyDescription="Les documents de vos cours apparaîtront ici."
        rowActions={(d) => (
          <a href={`/api/documents/${d.id}/download`}>
            <Button size="xs" variant="outline" icon={<Download className="h-3.5 w-3.5" />}>
              Télécharger
            </Button>
          </a>
        )}
      />
    </>
  );
}
