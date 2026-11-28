import { z } from "zod";
import { route, body, forbidden, bad } from "@/lib/api";
import { sql, logActivity } from "@/lib/db";
import { loadAttempt } from "@/lib/attempts";
import { recomputeAttempt } from "@/lib/exams";
import { emit } from "@/lib/realtime-server";
import { notify } from "@/lib/notify";

/** Correction manuelle par l'enseignant (questions ouvertes, fichiers, ou ajustement). */
export const POST = route(async (req, { params, user }) => {
  const { a, isStaff } = await loadAttempt(params.id, user);
  if (!isStaff) throw forbidden();
  if (a.status === "in_progress") throw bad("La copie n'a pas encore été déposée");
  const d = await body(
    req,
    z.object({
      answers: z.array(z.object({ question_id: z.string().uuid(), manual_points: z.number().min(0).nullable(), feedback: z.string().max(5000).nullable().optional() })).max(300),
    })
  );
  const qs = new Map((await sql`select id, points from exam_questions where exam_id = ${a.exam_id}`).map((q) => [q.id as string, Number(q.points)]));
  for (const x of d.answers) {
    const max = qs.get(x.question_id);
    if (max === undefined) throw bad("Question inconnue");
    if (x.manual_points !== null && x.manual_points > max) throw bad(`Points supérieurs au barème (${max})`);
    await sql`
      insert into exam_answers (attempt_id, question_id, manual_points, feedback)
      values (${params.id}, ${x.question_id}, ${x.manual_points}, ${x.feedback ?? null})
      on conflict (attempt_id, question_id) do update set manual_points = excluded.manual_points, feedback = excluded.feedback`;
  }
  const r = await recomputeAttempt(params.id);
  await sql`update exam_attempts set graded_by = ${user.id}, graded_at = now() where id = ${params.id}`;
  if (!r.pending) {
    await notify([a.student_id], { title: `Copie corrigée : ${a.title}`, body: `Votre test a été corrigé.`, link: `/student/exams/${a.exam_id}`, type: "exam" });
  }
  await logActivity(user.id, "attempt_grade", "attempt", params.id, { score: r.score });
  await emit({ scope: "attempts", ids: [params.id], course_id: a.course_id, exam_id: a.exam_id, user_ids: [a.student_id] });
  return r;
}, ["teacher"]);
