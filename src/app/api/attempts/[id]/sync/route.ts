import { z } from "zod";
import { route, body } from "@/lib/api";
import { sql } from "@/lib/db";
import { assertWritable, saveAnswers, saveEvents } from "@/lib/attempts";
import { finalizeAttempt } from "@/lib/exams";
import { emit } from "@/lib/realtime-server";

const answerSchema = z.object({
  question_id: z.string().uuid(),
  answer: z.union([z.string().max(50000), z.array(z.string().max(100)).max(50), z.number(), z.null()]),
});
const eventSchema = z.object({ type: z.string().max(40), detail: z.unknown().optional(), at: z.number().optional() });

/**
 * Copie de secours, envoyée toutes les 2 à 3 minutes pendant le test (réponses + journal de surveillance
 * en UNE requête). Le test se déroule dans le navigateur : cet envoi sert seulement à ne rien perdre
 * si l'appareil tombe en panne, et à reprendre sur un autre appareil.
 */
export const POST = route(async (req, { params, user }) => {
  const a = await assertWritable(params.id, user);
  const d = await body(req, z.object({ answers: z.array(answerSchema).max(300).default([]), events: z.array(eventSchema).max(500).default([]) }));
  await saveAnswers(params.id, a.exam_id, d.answers);
  const added = await saveEvents(params.id, d.events);
  const [r] = await sql`update exam_attempts set last_sync_at = now() where id = ${params.id} returning violations`;
  const max = Number((a.settings as { max_violations?: number })?.max_violations || 0);
  let autoSubmitted = false;
  if (max > 0 && r.violations >= max) {
    await finalizeAttempt(params.id, "violations");
    autoSubmitted = true;
  }
  // Signal à l'enseignant seulement s'il y a du nouveau côté surveillance
  if (added && !autoSubmitted) await emit({ scope: "attempts", ids: [params.id], course_id: a.course_id, exam_id: a.exam_id, user_ids: [a.student_id], event: "violations" });
  return { ok: true, violations: r.violations as number, max_violations: max, auto_submitted: autoSubmitted, saved_at: new Date().toISOString() };
});

/** navigator.sendBeacon (fermeture de la page) envoie en POST : même traitement. */
export const PUT = POST;
