import { z } from "zod";
import { route, body, bad, assertCourse, notFound } from "@/lib/api";
import { sql } from "@/lib/db";
import { saveGrades } from "@/lib/grades";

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
           eb.first_name || ' ' || eb.last_name as entered_by_name
    from grades g left join users eb on eb.id = g.entered_by
    where g.assessment_id = ${assessmentId}`;
}, ["teacher"]);

/** Enregistrement (une ou plusieurs cotes). */
export const PUT = route(async (req, { user }) => {
  const d = await body(
    req,
    z.object({
      assessment_id: z.string().uuid(),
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
  return saveGrades(d.assessment_id, d.entries, { by: user.id, source: d.source, overwrite: d.overwrite });
}, ["teacher"]);
