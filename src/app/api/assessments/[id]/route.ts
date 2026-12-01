import { route, body, assertCourse, notFound, bad, defined } from "@/lib/api";
import { sql, logActivity } from "@/lib/db";
import { emit } from "@/lib/realtime-server";
import { assessmentSchema } from "@/lib/schemas";
import { notify, courseStudentIds } from "@/lib/notify";
import { setCriteria } from "@/lib/grades";

async function load(id: string) {
  const [a] = await sql`select id, course_id, max_score, is_published from assessments where id = ${id}`;
  if (!a) throw notFound("Évaluation introuvable");
  return a;
}

export const PATCH = route(async (req, { params, user }) => {
  const a = await load(params.id);
  await assertCourse(user, a.course_id);
  const { criteria, ...rest } = await body(req, assessmentSchema.partial());
  const d = defined(rest);
  if (d.grouping_id) {
    const [w] = await sql`select 1 from work_groupings w join assessments a on a.course_id = w.course_id where w.id = ${d.grouping_id} and a.id = ${params.id}`;
    if (!w) throw bad("Ce groupement n'appartient pas au cours");
  }
  // Avec plusieurs cotations, le maxima est la somme des cotations (calculé)
  if (criteria && criteria.length >= 2) delete d.max_score;
  if (d.max_score !== undefined && d.max_score < a.max_score) {
    const [over] = await sql`select count(*)::int as c from grades where assessment_id = ${params.id} and score > ${d.max_score}`;
    if (over.c) throw bad(`${over.c} cote(s) dépassent le nouveau maxima /${d.max_score}`);
  }
  if (Object.keys(d).length) await sql`update assessments set ${sql(d)} where id = ${params.id}`;
  if (criteria) await setCriteria(params.id, criteria, user.id);
  if (d.is_published === true && !a.is_published) {
    const [c] = await sql`select name from courses where id = ${a.course_id}`;
    await notify(await courseStudentIds(a.course_id), { title: "Nouvelles cotes publiées", body: c?.name, link: "/student/grades", type: "grade" });
  }
  await logActivity(user.id, "assessment_update", "assessment", params.id);
  await emit({ scope: "assessments", course_id: a.course_id, ids: [params.id] });
  await emit({ scope: "grades", course_id: a.course_id, assessment_id: params.id });
  return { ok: true };
}, ["teacher"]);

export const DELETE = route(async (_req, { params, user }) => {
  const a = await load(params.id);
  await assertCourse(user, a.course_id);
  await sql`delete from assessments where id = ${params.id}`;
  await logActivity(user.id, "assessment_delete", "assessment", params.id);
  await emit({ scope: "assessments", course_id: a.course_id, ids: [params.id] });
  await emit({ scope: "grades", course_id: a.course_id });
  return { ok: true };
}, ["teacher"]);
