"use client";

import { useState } from "react";
import { Download, File, FileImage, FileSpreadsheet, FileText, Trash2, Upload } from "lucide-react";
import { Button, TextButton } from "@/components/ui/button";
import { FileDrop, Field, Input, Select } from "@/components/ui/form";
import { Modal, useConfirm } from "@/components/ui/overlay";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client";
import { fileSize, fmtDate } from "@/lib/utils";

export type Doc = {
  id: string;
  title: string;
  description: string | null;
  file_name: string;
  mime_type: string | null;
  size_bytes: number | null;
  course_id: string | null;
  exam_id: string | null;
  visibility: string;
  owner_id: string | null;
  owner_name?: string | null;
  course_code?: string | null;
  course_name?: string | null;
  exam_title?: string | null;
  created_at: string;
};

export function FileIcon({ mime, className = "h-5 w-5" }: { mime?: string | null; className?: string }) {
  if (mime?.startsWith("image/")) return <FileImage className={className} />;
  if (mime?.includes("sheet") || mime?.includes("excel") || mime?.includes("csv")) return <FileSpreadsheet className={className} />;
  if (mime?.includes("pdf") || mime?.includes("word") || mime?.startsWith("text/")) return <FileText className={className} />;
  return <File className={className} />;
}

/** Fenêtre d'envoi de document (cours, examen, ou personnel). */
export function UploadModal({
  open,
  onClose,
  onDone,
  courseId,
  examId,
  courses,
  allowPublic,
  personal,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
  courseId?: string | null;
  examId?: string | null;
  courses?: { id: string; code: string; name: string }[];
  allowPublic?: boolean;
  personal?: boolean;
}) {
  const toast = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [course, setCourse] = useState(courseId || "");
  const [visibility, setVisibility] = useState(personal ? "private" : courseId || examId ? "course" : "staff");
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (!files.length) return;
    setBusy(true);
    try {
      for (const f of files) {
        const fd = new FormData();
        fd.append("file", f);
        fd.append("title", files.length === 1 && title ? title : f.name);
        if (description) fd.append("description", description);
        if (examId) fd.append("exam_id", examId);
        else if (course) fd.append("course_id", course);
        fd.append("visibility", visibility);
        await api("/api/documents", { form: fd });
      }
      toast.success(`${files.length} document(s) envoyé(s)`);
      setFiles([]);
      setTitle("");
      setDescription("");
      onDone();
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Ajouter des documents"
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" loading={busy} disabled={!files.length} icon={<Upload className="h-4 w-4" />} onClick={send}>
            Envoyer {files.length > 1 ? `(${files.length})` : ""}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <FileDrop multiple onFiles={(f) => setFiles((x) => [...x, ...f])} hint="PDF, Word, Excel, images… 50 Mo max. par fichier" />
        {files.length > 0 && (
          <ul className="space-y-1">
            {files.map((f, i) => (
              <li key={i} className="flex items-center gap-2 rounded-lg bg-subtle px-3 py-1.5 text-sm">
                <FileIcon mime={f.type} className="h-4 w-4 text-muted" />
                <span className="flex-1 truncate">{f.name}</span>
                <span className="text-xs text-muted">{fileSize(f.size)}</span>
                <button onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} className="text-faint hover:text-red-600">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {files.length === 1 && (
          <Field label="Titre">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={files[0].name} />
          </Field>
        )}
        <Field label="Description">
          <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="optionnel" />
        </Field>
        {!examId && !personal && courses && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Cours">
              <Select value={course} onChange={(e) => (setCourse(e.target.value), setVisibility(e.target.value ? "course" : "staff"))}>
                <option value="">— Aucun (général) —</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Visibilité">
              <Select value={visibility} onChange={(e) => setVisibility(e.target.value)}>
                {course && <option value="course">Étudiants du cours</option>}
                <option value="staff">Enseignants uniquement</option>
                {allowPublic && <option value="public">Tout le monde</option>}
                <option value="private">Privé (moi seul)</option>
              </Select>
            </Field>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function DocList({ docs, canDelete, onChanged }: { docs: Doc[]; canDelete?: (d: Doc) => boolean; onChanged?: () => void }) {
  const confirm = useConfirm();
  const toast = useToast();
  if (!docs.length) return <p className="py-6 text-center text-sm text-muted">Aucun document</p>;
  return (
    <ul className="divide-y divide-line">
      {docs.map((d) => (
        <li key={d.id} className="flex items-center gap-3 py-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-accent-soft text-accent">
            <FileIcon mime={d.mime_type} className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{d.title}</div>
            <div className="truncate text-xs text-muted">
              {d.file_name} · {fileSize(d.size_bytes)} · {fmtDate(d.created_at)}
            </div>
          </div>
          <a href={`/api/documents/${d.id}/download`} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-hover hover:text-fg" title="Télécharger">
            <Download className="h-4 w-4" />
          </a>
          {canDelete?.(d) && (
            <TextButton
              title="Supprimer"
              className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-hover hover:text-red-600"
              icon={<Trash2 className="h-4 w-4" />}
              onClick={async () => {
                if (!(await confirm({ title: "Supprimer ce document ?", message: d.title, danger: true, confirmLabel: "Supprimer" }))) return;
                await api(`/api/documents/${d.id}`, { method: "DELETE" }).then(() => toast.success("Document supprimé"), (e) => toast.error(e.message));
                onChanged?.();
              }}
            />
          )}
        </li>
      ))}
    </ul>
  );
}
