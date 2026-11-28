"use client";

import { CheckCircle2, Circle, Download, Paperclip, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export type AttemptQuestion = {
  id: string;
  type: "single" | "multiple" | "true_false" | "short_text" | "long_text" | "number" | "file";
  prompt: string;
  points: number;
  required: boolean;
  options: { id: string; label: string }[];
  attachment_url: string | null;
  attachment_name: string | null;
  answer: unknown;
  file_name: string | null;
  file_url?: string | null;
  is_correct?: boolean | null;
  points_awarded?: number | null;
  auto_points?: number | null;
  manual_points?: number | null;
  feedback?: string | null;
  correct?: unknown;
  explanation?: string | null;
};

export type AttemptPayload = {
  id: string;
  exam_id: string;
  title: string;
  instructions: string | null;
  settings: Record<string, unknown>;
  status: "in_progress" | "submitted" | "pending_review" | "graded";
  started_at: string;
  deadline_at: string | null;
  submitted_at: string | null;
  submit_reason: string | null;
  violations: number;
  server_now: string;
  questions: AttemptQuestion[];
  attachments: { id: string; title: string; file_name: string; mime_type: string | null; size_bytes: number | null }[];
  results_visible: boolean;
  score: number | null;
  max_score: number;
  student?: { id: string; full_name: string; matricule: string | null; email: string | null };
  events?: { id: number; type: string; detail: unknown; snapshot_url: string | null; created_at: string }[];
  auto_score?: number | null;
  manual_score?: number | null;
  ip?: string | null;
  user_agent?: string | null;
};

export function QuestionAttachment({ q }: { q: AttemptQuestion }) {
  if (!q.attachment_url) return null;
  const isImg = /\.(png|jpe?g|gif|webp|svg)$/i.test(q.attachment_name || "");
  return isImg ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={q.attachment_url} alt="" className="mt-3 max-h-80 rounded-xl border border-line object-contain" />
  ) : (
    <a href={q.attachment_url} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm text-accent hover:bg-hover">
      <Paperclip className="h-4 w-4" /> {q.attachment_name}
    </a>
  );
}

/** Affiche la réponse de l'étudiant (et la bonne réponse si disponible). */
export function AnswerView({ q }: { q: AttemptQuestion }) {
  const correct = Array.isArray(q.correct) ? (q.correct as string[]) : null;
  if (q.type === "single" || q.type === "multiple" || q.type === "true_false") {
    const chosen = new Set(Array.isArray(q.answer) ? (q.answer as string[]) : q.answer != null ? [String(q.answer)] : []);
    return (
      <ul className="space-y-1">
        {q.options.map((o) => {
          const picked = chosen.has(o.id);
          const good = correct?.includes(o.id);
          return (
            <li
              key={o.id}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm",
                picked && good && "bg-success-50 text-success-800 dark:bg-success-500/10 dark:text-success-300",
                picked && correct && !good && "bg-red-50 text-red-800 dark:bg-red-500/10 dark:text-red-300",
                picked && !correct && "bg-accent-soft text-fg",
                !picked && "text-muted"
              )}
            >
              {picked ? (
                correct ? (
                  good ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success-600 dark:text-success-400" /> : <XCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-accent" />
                )
              ) : (
                <Circle className={cn("h-4 w-4 shrink-0", good ? "text-success-500" : "text-faint")} />
              )}
              <span className="flex-1">{o.label}</span>
              {!picked && good && <span className="text-xs font-medium text-success-600 dark:text-success-400">bonne réponse</span>}
              {picked && <span className="text-xs opacity-70">choisie</span>}
            </li>
          );
        })}
      </ul>
    );
  }
  if (q.type === "file")
    return q.file_name ? (
      <a href={q.file_url || "#"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm text-accent hover:bg-hover">
        <Download className="h-4 w-4" /> {q.file_name}
      </a>
    ) : (
      <p className="text-sm italic text-faint">Aucun fichier déposé</p>
    );
  const text = q.answer == null || q.answer === "" ? null : String(q.answer);
  return (
    <div className="space-y-2">
      <div className={cn("whitespace-pre-wrap rounded-lg border border-line bg-subtle px-3 py-2 text-sm", !text && "italic text-faint")}>{text ?? "Sans réponse"}</div>
      {q.type === "short_text" && correct && correct.length > 0 && <p className="text-xs text-success-600">Réponses acceptées : {correct.join(" · ")}</p>}
      {q.type === "number" && q.correct != null && typeof q.correct === "object" && (
        <p className="text-xs text-success-600">
          Réponse attendue : {(q.correct as { value: number }).value} (± {(q.correct as { tolerance: number }).tolerance || 0})
        </p>
      )}
    </div>
  );
}
