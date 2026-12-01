"use client";

import { useState } from "react";
import { Upload } from "lucide-react";
import { Card } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Loader } from "@/components/ui/feedback";
import { DocList, UploadModal, type Doc } from "@/components/documents-panel";
import { useQuery } from "@/hooks/use-query";
import { useUser } from "@/components/shell/app-shell";

/**
 * Onglet « Documents » d'un cours : supports, énoncés, notes…
 * Visibles et téléchargeables directement par les étudiants inscrits (ils sont prévenus à chaque ajout).
 */
export function CourseDocuments({ courseId }: { courseId: string }) {
  const me = useUser();
  const [open, setOpen] = useState(false);
  const { data, refetch } = useQuery<Doc[]>(`/api/documents?course_id=${courseId}`, { live: ["documents"] });
  const docs = (data || []).filter((d) => !d.exam_id);
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">Documents du cours</h3>
          <p className="text-xs text-muted">Les étudiants inscrits les voient dans « Documents » et peuvent les télécharger directement.</p>
        </div>
        <Button size="sm" variant="primary" icon={<Upload className="h-4 w-4" />} onClick={() => setOpen(true)}>
          Ajouter un document
        </Button>
      </div>
      <div className="px-5 py-2">
        {!data ? (
          <Loader label="Chargement des documents…" size="md" className="py-10" />
        ) : (
          <DocList docs={docs} canDelete={(d) => me.role === "admin" || d.owner_id === me.id} onChanged={refetch} />
        )}
      </div>
      <UploadModal open={open} onClose={() => setOpen(false)} onDone={refetch} courseId={courseId} />
    </Card>
  );
}
