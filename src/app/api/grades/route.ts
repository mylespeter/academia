import { z } from "zod";
import { route, body, bad, assertCourse, notFound } from "@/lib/api";
import { sql } from "@/lib/db";
import { criteriaOf, saveGrades, saveParts } from "@/lib/grades";

async function courseOf(assessmentId: string) {
  const [a] = await sql`select course_id from assessments where id = ${assessmentId}`;
  if (!a) throw notFound("Évaluation introuvable");
  return a.course_id as string;
}

/** Cotes d'une évaluation. */
export const GET = route(async (req, { user }) => {
  const assessmentId = req.nextUrl.searchParams.get("assessment_id");
  if (!assessmentId) throw bad("assessment_id requis");
  await assertCourse(user, await courseOf(assessmentId));
  return sql`
    select g.student_id, g.score, g.is_absent, g.comment, g.source, g.updated_at,
           eb.first_name || ' ' || eb.last_name as entered_by_name,
           (select jsonb_object_agg(p.criterion_id, p.score) from grade_parts p
             where p.assessment_id = g.assessment_id and p.student_id = g.student_id) as parts
    from grades g left join users eb on eb.id = g.entered_by
    where g.assessment_id = ${assessmentId}`;
}, ["teacher"]);

/** Enregistrement (une ou plusieurs cotes). */
export const PUT = route(async (req, { user }) => {
  const d = await body(
    req,
    z.object({
      assessment_id: z.string().uuid(),
      /** Cotation précise (évaluation à plusieurs cotations). */
      criterion_id: z.string().uuid().optional(),
      entries: z
        .array(
          z.object({
            student_id: z.string().uuid(),
            score: z.number().min(0).nullable(),
            is_absent: z.boolean().optional(),
            comment: z.string().max(500).nullable().optional(),
          })
        )
        .min(1)
        .max(5000),
      source: z.enum(["manual", "import"]).optional(),
      overwrite: z.boolean().optional(),
    })
  );
  await assertCourse(user, await courseOf(d.assessment_id));
  if (d.criterion_id) return saveParts(d.assessment_id, d.criterion_id, d.entries, { by: user.id });
  // Évaluation à plusieurs cotations : la cote se saisit par cotation (sauf « absent » ou effacer)
  if (d.entries.some((e) => e.score !== null) && (await criteriaOf(d.assessment_id)).length) {
    throw bad("Cette évaluation a plusieurs cotations : saisissez la cote de chaque cotation dans « Saisie des cotes ».");
  }
  if (d.entries.some((e) => e.score === null && !e.is_absent)) {
    const cleared = d.entries.filter((e) => e.score === null && !e.is_absent).map((e) => e.student_id);
    await sql`delete from grade_parts where assessment_id = ${d.assessment_id} and student_id in ${sql(cleared)}`;
  }
  return saveGrades(d.assessment_id, d.entries, { by: user.id, source: d.source, overwrite: d.overwrite });
}, ["teacher"]);
