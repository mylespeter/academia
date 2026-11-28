import { z } from "zod";
import { route, body, assertCourse, notFound, bad } from "@/lib/api";
import { sql } from "@/lib/db";
import { pushGrade } from "@/lib/exams";
import { emit } from "@/lib/realtime-server";

/**
 * Lie le test à une évaluation (existante ou nouvelle) et reporte
 * la meilleure note de chaque étudiant dans les cotes.
 */
export const POST = route(async (req, { params, user }) => {
  const [e] = await sql`select id, course_id, title, assessment_id from exams where id = ${params.id}`;
  if (!e) throw notFound();
  await assertCourse(user, e.course_id);
  const d = await body(
    req,
    z.object({
      assessment_id: z.string().uuid().optional(),
      create: z.object({ category_id: z.string().uuid(), max_score: z.number().positive() }).optional(),
    })
  );
  let aid = d.assessment_id ?? e.assessment_id;
  if (d.create) {
    const [n] = await sql`select coalesce(max(number),0)+1 as n from assessments where course_id = ${e.course_id} and category_id = ${d.create.category_id}`;
    const [a] = await sql`
      insert into assessments (course_id, category_id, number, title, max_score, created_by)
      values (${e.course_id}, ${d.create.category_id}, ${n.n}, ${e.title}, ${d.create.max_score}, ${user.id}) returning id`;
    aid = a.id;
  }
  if (!aid) throw bad("Choisissez ou créez une évaluation");
  const [chk] = await sql`select course_id from assessments where id = ${aid}`;
  if (!chk || chk.course_id !== e.course_id) throw bad("Évaluation invalide pour ce cours");
  await sql`update exams set assessment_id = ${aid} where id = ${params.id}`;
  const students = await sql`select distinct student_id from exam_attempts where exam_id = ${params.id} and status = 'graded'`;
  for (const s of students) await pushGrade(params.id, s.student_id);
  await emit({ scope: "exams", ids: [params.id], course_id: e.course_id });
  await emit({ scope: "assessments", course_id: e.course_id });
  return { ok: true, assessment_id: aid, synced: students.length };
}, ["teacher"]);

/** Traitement potentiellement long : délai étendu (Vercel). */
export const maxDuration = 60;
