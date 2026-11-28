"use client";

import { useState } from "react";
import { Download, FolderOpen, Upload } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { PageHeader } from "@/components/ui/layout";
import { Tabs } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/feedback";
import { FileIcon, UploadModal, type Doc } from "@/components/documents-panel";
import { useQuery } from "@/hooks/use-query";
import { useUser } from "@/components/shell/app-shell";
import { api } from "@/lib/client";
import { fileSize, fmtDate } from "@/lib/utils";

export default function StudentDocuments() {
  const me = useUser();
  const [tab, setTab] = useState<"course" | "mine">("course");
  const { data, loading, refetch } = useQuery<Doc[]>(`/api/documents${tab === "mine" ? "?scope=mine" : ""}`, { live: ["documents"] });
  const [open, setOpen] = useState(false);
  const rows = (data || []).filter((d) => (tab === "mine" ? d.owner_id === me.id : d.owner_id !== me.id));

  const columns: Column<Doc>[] = [
    {
      id: "title",
      header: "Document",
      hideable: false,
      minWidth: 260,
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
    { id: "course", header: "Cours", accessor: (d) => d.course_code || (d.exam_title ? "Examen" : "Général"), filter: "select" },
    { id: "source", header: "Source", accessor: (d) => (d.exam_title ? `Test : ${d.exam_title}` : d.owner_name), filter: "select", cell: (d) => (d.exam_title ? <Badge tone="purple">{d.exam_title}</Badge> : <span>{d.owner_name}</span>) },
    { id: "size", header: "Taille", accessor: (d) => d.size_bytes, align: "right", cell: (d) => fileSize(d.size_bytes) },
    { id: "date", header: "Ajouté le", accessor: (d) => d.created_at, filter: "date", cell: (d) => fmtDate(d.created_at) },
  ];

  return (
    <>
      <PageHeader
        title="Documents"
        description="Supports de cours partagés par vos enseignants et vos documents personnels."
        actions={
          tab === "mine" && (
            <Button size="sm" variant="primary" icon={<Upload className="h-4 w-4" />} onClick={() => setOpen(true)}>
              Ajouter un document
            </Button>
          )
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        className="mb-4"
        items={[
          { value: "course", label: "Documents de cours", icon: <FolderOpen className="h-4 w-4" /> },
          { value: "mine", label: "Mes documents", icon: <Upload className="h-4 w-4" /> },
        ]}
      />
      <DataTable
        id={`student-docs-${tab}`}
        data={rows}
        loading={loading}
        columns={columns}
        rowKey={(d) => d.id}
        quickFilters={["course"]}
        exportName="documents"
        selectable={tab === "mine"}
        rowActions={(d) => (
          <a href={`/api/documents/${d.id}/download`}>
            <Button size="xs" variant="outline" icon={<Download className="h-3.5 w-3.5" />}>
              Télécharger
            </Button>
          </a>
        )}
        batchActions={
          tab === "mine"
            ? (sel, clear) => (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-red-600"
                  onClick={async () => {
                    for (const d of sel) await api(`/api/documents/${d.id}`, { method: "DELETE" });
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
      <UploadModal open={open} onClose={() => setOpen(false)} onDone={refetch} personal />
    </>
  );
}
