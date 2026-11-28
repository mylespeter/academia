"use client";

import { useEffect } from "react";
import { AlertTriangle, Check, CloudOff, Loader2, RotateCw, X } from "lucide-react";
import { dismissFailed, pendingCount, retryNow, useGradeQueue } from "@/lib/grade-sync";
import { cn, fmtScore } from "@/lib/utils";

/** Indicateur discret de synchronisation des cotes (+ alerte avant de quitter si des cotes ne sont pas envoyées). */
export function GradeSyncStatus({ className }: { className?: string }) {
  const q = useGradeQueue();
  const n = Object.keys(q.pending).length;

  useEffect(() => {
    const f = (e: BeforeUnloadEvent) => {
      if (pendingCount()) e.preventDefault();
    };
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, []);

  return (
    <div className={cn("flex flex-col items-end gap-1.5", className)}>
      {q.offline && n > 0 ? (
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
          <CloudOff className="h-3.5 w-3.5" />
          Hors ligne · {n} cote(s) gardée(s) sur cet appareil
          <button onClick={retryNow} className="ml-1 inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline">
            <RotateCw className="h-3 w-3" /> Réessayer
          </button>
        </span>
      ) : n > 0 ? (
        <span className="inline-flex items-center gap-1.5 text-xs text-muted">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> {n} en cours d&apos;envoi…
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5 text-xs text-success-600 dark:text-success-400">
          <Check className="h-3.5 w-3.5" /> Tout est synchronisé
        </span>
      )}
      {q.failed.length > 0 && (
        <div className="w-full max-w-sm rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-500/10 dark:text-red-300">
          <div className="flex items-center gap-1.5 font-medium">
            <AlertTriangle className="h-3.5 w-3.5" /> {q.failed.length} cote(s) refusée(s) par le serveur
            <button onClick={dismissFailed} className="ml-auto opacity-70 hover:opacity-100" title="Masquer">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <ul className="mt-1 space-y-0.5">
            {q.failed.slice(-4).map((f) => (
              <li key={`${f.assessment_id}:${f.student_id}:${f.at}`}>
                {f.label || "Cote"} ({f.is_absent ? "abs" : fmtScore(f.score)}) — {f.error}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
