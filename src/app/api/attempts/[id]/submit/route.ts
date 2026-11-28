import { z } from "zod";
import { route, body, forbidden } from "@/lib/api";
import { finalizeAttempt } from "@/lib/exams";
import { loadAttempt, resultsVisible } from "@/lib/attempts";

/** Dépôt de la copie : correction automatique immédiate. */
export const POST = route(async (req, { params, user }) => {
  const { a, isOwner } = await loadAttempt(params.id, user);
  if (!isOwner) throw forbidden();
  const { reason } = await body(req, z.object({ reason: z.enum(["submit", "timeout", "violations"]).default("submit") }));
  if (a.status !== "in_progress") return { already: true };
  const r = await finalizeAttempt(params.id, reason);
  const visible = resultsVisible(a);
  return { ok: true, pending_review: r.pending, score: visible ? r.score : null, max: r.max, results_visible: visible };
});
