import { z } from "zod";
import { route, bad, body, assertCourse, notFound } from "@/lib/api";
import { sql } from "@/lib/db";
import { courseSheet } from "@/lib/grades";
import { emit } from "@/lib/realtime-server";

export const GET = route(async (req, { user }) => {
  const courseId = req.nextUrl.searchParams.get("course_id");
  if (!courseId) throw bad("course_id requis");
  await assertCourse(user, courseId);
  return courseSheet(courseId);
}, ["teacher"]);

/**
 * Inclure / exclure des colonnes de la fiche de cotation.
 * Ids : uuid d'une évaluation, ou « exam:<uuid> » pour un test passé sur l'app.
 */
export const PATCH = route(async (req, { user }) => {
  const d = await body(
    req,
    z.object({
      course_id: z.string().uuid(),
      columns: z.array(z.object({ id: z.string().max(60), include: z.boolean() })).min(1).max(500),
    })
  );
  await assertCourse(user, d.course_id);
  for (const c of d.columns) {
    if (c.id.startsWith("exam:")) {
      const id = z.string().uuid().parse(c.id.slice(5));
      const r = await sql`update exams set include_in_sheet = ${c.include} where id = ${id} and course_id = ${d.course_id} returning id`;
      if (!r.length) throw notFound("Test introuvable");
    } else {
      const id = z.string().uuid().parse(c.id);
      const r = await sql`update assessments set include_in_sheet = ${c.include} where id = ${id} and course_id = ${d.course_id} returning id`;
      if (!r.length) throw notFound("Évaluation introuvable");
    }
  }
  await emit({ scope: "assessments", course_id: d.course_id });
  return { ok: true };
}, ["teacher"]);
