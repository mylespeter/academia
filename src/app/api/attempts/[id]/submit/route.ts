import { z } from "zod";
import { route, body, forbidden } from "@/lib/api";
import { sql } from "@/lib/db";
import { finalizeAttempt } from "@/lib/exams";
import { lateSeconds, loadAttempt, resultsVisible, saveAnswers, saveEvents } from "@/lib/attempts";

const schema = z.object({
  reason: z.enum(["submit", "timeout", "violations"]).default("submit"),
  /** Copie complète, conservée dans le navigateur pendant tout le test. */
  answers: z
    .array(z.object({ question_id: z.string().uuid(), answer: z.union([z.string().max(50000), z.array(z.string().max(100)).max(50), z.number(), z.null()]) }))
    .max(300)
    .default([]),
  events: z.array(z.object({ type: z.string().max(40), detail: z.unknown().optional(), at: z.number().optional() })).max(500).default([]),
});

/**
 * Dépôt de la copie : UNE requête avec toutes les réponses, puis correction automatique.
 * Une copie qui arrive après l'heure limite (réseau coupé) est acceptée et marquée « en retard ».
 */
export const POST = route(async (req, { params, user }) => {
  const { a, isOwner } = await loadAttempt(params.id, user);
  if (!isOwner) throw forbidden();
  const d = await body(req, schema);

  // Tentative déjà close par le serveur à l'heure limite, avant l'arrivée de la copie du navigateur :
  // on accepte la copie (une seule fois, dans les 24 h) et on recorrige.
  const closedByTimeout =
    a.status !== "in_progress" && a.submit_reason === "timeout" && !a.client_copy_at && d.answers.length > 0 && a.submitted_at && Date.now() - new Date(a.submitted_at).getTime() < 24 * 3600_000;
  if (a.status !== "in_progress" && !closedByTimeout) return { already: true };

  await saveAnswers(params.id, a.exam_id, d.answers);
  await saveEvents(params.id, d.events);
  const late = lateSeconds(a.deadline_at);
  await sql`update exam_attempts set client_copy_at = now(), last_sync_at = now(), late_seconds = coalesce(${late}, late_seconds) where id = ${params.id}`;
  const r = await finalizeAttempt(params.id, d.reason);
  const visible = resultsVisible(a);
  return { ok: true, late_seconds: late, pending_review: r.pending, score: visible ? r.score : null, max: r.max, results_visible: visible };
});
