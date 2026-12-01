"use client";

import { useRef, useState } from "react";
import {
  Loader2,
  AlignLeft,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  CheckSquare,
  CircleDot,
  Copy,
  FileUp,
  Hash,
  Paperclip,
  Plus,
  ToggleLeft,
  Trash2,
  Type,
  X,
} from "lucide-react";
import { Input, Switch, Textarea } from "@/components/ui/form";
import { Badge } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";
import { FileChip } from "@/components/file-icon";

export type QType = "single" | "multiple" | "true_false" | "short_text" | "long_text" | "number" | "file";
export interface QDraft {
  id?: string;
  _key: string;
  type: QType;
  prompt: string;
  options: { id: string; label: string }[];
  correct: unknown;
  points: number;
  explanation: string | null;
  required: boolean;
  attachment_path: string | null;
  attachment_name: string | null;
  attachment_url?: string | null;
}

export const Q_TYPES: { type: QType; label: string; icon: React.ReactNode; auto: boolean }[] = [
  { type: "single", label: "Choix unique", icon: <CircleDot className="h-4 w-4" />, auto: true },
  { type: "multiple", label: "Choix multiples", icon: <CheckSquare className="h-4 w-4" />, auto: true },
  { type: "true_false", label: "Vrai / Faux", icon: <ToggleLeft className="h-4 w-4" />, auto: true },
  { type: "short_text", label: "Réponse courte", icon: <Type className="h-4 w-4" />, auto: true },
  { type: "number", label: "Numérique", icon: <Hash className="h-4 w-4" />, auto: true },
  { type: "long_text", label: "Rédaction (correction manuelle)", icon: <AlignLeft className="h-4 w-4" />, auto: false },
  { type: "file", label: "Dépôt de fichier", icon: <FileUp className="h-4 w-4" />, auto: false },
];

const rid = () => Math.random().toString(36).slice(2, 9);

export function newQuestion(type: QType): QDraft {
  const base: QDraft = { _key: rid(), type, prompt: "", options: [], correct: null, points: 1, explanation: null, required: true, attachment_path: null, attachment_name: null };
  if (type === "single" || type === "multiple")
    return { ...base, options: [{ id: rid(), label: "" }, { id: rid(), label: "" }, { id: rid(), label: "" }], correct: [] };
  if (type === "true_false") return { ...base, options: [{ id: "true", label: "Vrai" }, { id: "false", label: "Faux" }], correct: ["true"] };
  if (type === "short_text") return { ...base, correct: [] };
  if (type === "number") return { ...base, correct: { value: null, tolerance: 0 } };
  if (type === "long_text" || type === "file") return { ...base, points: 5 };
  return base;
}

export function QuestionEditor({
  q,
  index,
  total,
  onChange,
  onRemove,
  onMove,
  onDuplicate,
}: {
  q: QDraft;
  index: number;
  total: number;
  onChange: (q: QDraft) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
  onDuplicate: () => void;
}) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const meta = Q_TYPES.find((t) => t.type === q.type)!;
  const correct = Array.isArray(q.correct) ? (q.correct as string[]) : [];
  const set = (p: Partial<QDraft>) => onChange({ ...q, ...p });

  const toggleCorrect = (id: string) => {
    if (q.type === "multiple") set({ correct: correct.includes(id) ? correct.filter((x) => x !== id) : [...correct, id] });
    else set({ correct: [id] });
  };

  const [uploading, setUploading] = useState(false);
  const upload = async (f: File) => {
    const fd = new FormData();
    fd.append("file", f);
    setUploading(true);
    try {
      const r = await api<{ path: string; name: string; url: string }>("/api/uploads", { form: fd });
      set({ attachment_path: r.path, attachment_name: r.name, attachment_url: r.url });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const incomplete =
    !q.prompt.trim() ||
    ((q.type === "single" || q.type === "multiple") && (q.options.filter((o) => o.label.trim()).length < 2 || !correct.length)) ||
    (q.type === "number" && (q.correct as { value: number | null })?.value == null);

  return (
    <div className={cn("card overflow-hidden", incomplete && "border-amber-300 dark:border-amber-500/40")}>
      <div className="flex items-center gap-3 border-b border-line bg-subtle/60 px-4 py-2.5">
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-primary text-xs font-bold text-primary-fg">{index + 1}</span>
        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-muted">
          {meta.icon} {meta.label}
        </span>
        {meta.auto ? <Badge tone="green">Correction auto</Badge> : <Badge tone="amber">Correction manuelle</Badge>}
        {incomplete && <Badge tone="amber">Incomplète</Badge>}
        <div className="ml-auto flex items-center gap-1">
          <div className="mr-2 flex items-center gap-1.5 text-sm">
            <Input type="number" min={0} step="0.25" value={q.points} onChange={(e) => set({ points: Number(e.target.value) })} className="h-8 w-20 text-right" />
            <span className="text-muted">pt(s)</span>
          </div>
          <IconBtn disabled={index === 0} onClick={() => onMove(-1)} title="Monter">
            <ArrowUp className="h-4 w-4" />
          </IconBtn>
          <IconBtn disabled={index === total - 1} onClick={() => onMove(1)} title="Descendre">
            <ArrowDown className="h-4 w-4" />
          </IconBtn>
          <IconBtn onClick={onDuplicate} title="Dupliquer">
            <Copy className="h-4 w-4" />
          </IconBtn>
          <IconBtn onClick={onRemove} title="Supprimer" danger>
            <Trash2 className="h-4 w-4" />
          </IconBtn>
        </div>
      </div>
      <div className="space-y-4 p-4">
        <Textarea value={q.prompt} onChange={(e) => set({ prompt: e.target.value })} placeholder="Énoncé de la question…" className="min-h-[70px] text-[15px]" />

        <div className="flex items-center gap-3">
          {q.attachment_path ? (
            <FileChip
              compact
              name={q.attachment_name || "Pièce jointe"}
              href={q.attachment_url}
              className="w-fit max-w-full sm:min-w-[200px]"
              trailing={
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    set({ attachment_path: null, attachment_name: null, attachment_url: null });
                  }}
                  title="Retirer la pièce jointe"
                  className="ml-1 text-faint hover:text-red-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              }
            />
          ) : (
            <button
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-fg disabled:cursor-wait disabled:opacity-60"
            >
              {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Paperclip className="h-3.5 w-3.5" />}
              {uploading ? "Envoi du fichier…" : "Joindre une image ou un document"}
            </button>
          )}
          <input ref={fileRef} type="file" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        </div>

        {(q.type === "single" || q.type === "multiple" || q.type === "true_false") && (
          <div className="space-y-2">
            <p className="text-xs text-muted">{q.type === "multiple" ? "Cochez toutes les bonnes réponses" : "Cliquez sur la bonne réponse"}</p>
            {q.options.map((o, i) => {
              const ok = correct.includes(o.id);
              return (
                <div key={o.id} className="flex items-center gap-2">
                  <button
                    onClick={() => toggleCorrect(o.id)}
                    className={cn(
                      "grid h-8 w-8 shrink-0 place-items-center rounded-lg border transition",
                      ok ? "border-success-500 bg-success-500 text-white" : "border-line text-faint hover:border-success-400"
                    )}
                    title={ok ? "Bonne réponse" : "Marquer comme bonne réponse"}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                  </button>
                  <span className="w-5 text-center text-xs font-semibold text-muted">{String.fromCharCode(65 + i)}</span>
                  <Input
                    value={o.label}
                    disabled={q.type === "true_false"}
                    onChange={(e) => set({ options: q.options.map((x) => (x.id === o.id ? { ...x, label: e.target.value } : x)) })}
                    placeholder={`Option ${i + 1}`}
                    className={cn(ok && "border-success-300 bg-success-50/40 dark:bg-success-500/5")}
                  />
                  {q.type !== "true_false" && (
                    <IconBtn
                      disabled={q.options.length <= 2}
                      onClick={() => set({ options: q.options.filter((x) => x.id !== o.id), correct: correct.filter((x) => x !== o.id) })}
                    >
                      <X className="h-4 w-4" />
                    </IconBtn>
                  )}
                </div>
              );
            })}
            {q.type !== "true_false" && q.options.length < 12 && (
              <button onClick={() => set({ options: [...q.options, { id: rid(), label: "" }] })} className="ml-[72px] inline-flex items-center gap-1 text-sm text-accent hover:underline">
                <Plus className="h-4 w-4" /> Ajouter une option
              </button>
            )}
          </div>
        )}

        {q.type === "short_text" && (
          <AcceptedAnswers values={correct} onChange={(v) => set({ correct: v })} />
        )}

        {q.type === "number" && (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-muted">Bonne réponse</span>
            <Input
              type="number"
              step="any"
              value={(q.correct as { value: number | null })?.value ?? ""}
              onChange={(e) => set({ correct: { ...(q.correct as object), value: e.target.value === "" ? null : Number(e.target.value) } })}
              className="w-36"
            />
            <span className="text-muted">tolérance ±</span>
            <Input
              type="number"
              step="any"
              min={0}
              value={(q.correct as { tolerance: number })?.tolerance ?? 0}
              onChange={(e) => set({ correct: { ...(q.correct as object), tolerance: Number(e.target.value) } })}
              className="w-28"
            />
          </div>
        )}

        {(q.type === "long_text" || q.type === "file") && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
            La copie sera placée « en attente de correction ». La cote finale sera calculée après votre correction.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-6 border-t border-line pt-3">
          <Switch size="sm" checked={q.required} onChange={(v) => set({ required: v })} label={<span className="text-[13px]">Obligatoire</span>} />
          <input
            value={q.explanation ?? ""}
            onChange={(e) => set({ explanation: e.target.value || null })}
            placeholder="Explication affichée après correction (optionnel)"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-muted outline-none placeholder:text-faint"
          />
        </div>
      </div>
    </div>
  );
}

function AcceptedAnswers({ values, onChange }: { values: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted">Réponses acceptées (insensible à la casse et aux accents). Laissez vide pour une correction manuelle.</p>
      <div className="flex flex-wrap gap-2">
        {values.map((v, i) => (
          <span key={i} className="inline-flex items-center gap-1 rounded-lg bg-success-50 px-2 py-1 text-sm text-success-700 dark:bg-success-500/10 dark:text-success-400">
            {v}
            <button onClick={() => onChange(values.filter((_, j) => j !== i))}>
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
        <input
          placeholder="Ajouter une réponse + Entrée"
          className="h-8 min-w-0 flex-1 rounded-lg sm:min-w-[200px] sm:flex-none border border-line bg-surface px-2 text-sm outline-none focus:border-brand-500"
          onKeyDown={(e) => {
            const t = e.currentTarget;
            if (e.key === "Enter" && t.value.trim()) {
              e.preventDefault();
              onChange([...values, t.value.trim()]);
              t.value = "";
            }
          }}
        />
      </div>
    </div>
  );
}

function IconBtn({ children, onClick, disabled, title, danger }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; title?: string; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn("grid h-8 w-8 place-items-center rounded-lg text-muted transition hover:bg-hover disabled:opacity-30", danger ? "hover:text-red-600" : "hover:text-fg")}
    >
      {children}
    </button>
  );
}
