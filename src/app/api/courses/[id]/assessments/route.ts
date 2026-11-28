import { route, body, assertCourse, forbidden } from "@/lib/api";
import { sql, logActivity } from "@/lib/db";
import { emit } from "@/lib/realtime-server";
import { assessmentSchema } from "@/lib/schemas";

/** Évaluations d'un cours (avec statistiques). */
export const GET = route(async (_req, { params, user }) => {
  if (user.role === "student") throw forbidden();
  await assertCourse(user, params.id);
  return sql`
    select a.*, gc.name as category_name, gc.code as category_code, gc.color as category_color,
      coalesce(a.title, gc.name || ' N°' || a.number) as label,
      (select count(*)::int from grades g where g.assessment_id = a.id and (g.score is not null or g.is_absent)) as graded_count,
      (select avg(g.score)::float from grades g where g.assessment_id = a.id and g.score is not null) as avg_score,
      (select e.id from exams e where e.assessment_id = a.id limit 1) as exam_id
    from assessments a join grade_categories gc on gc.id = a.category_id
    where a.course_id = ${params.id}
    order by gc.sort_order, a.number`;
}, ["teacher"]);

export const POST = route(async (req, { params, user }) => {
  await assertCourse(user, params.id);
  const d = await body(req, assessmentSchema);
  let number = d.number;
  if (!number) {
    const [n] = await sql`select coalesce(max(number), 0) + 1 as n from assessments where course_id = ${params.id} and category_id = ${d.category_id}`;
    number = Number(n.n);
  }
  const [a] = await sql`
    insert into assessments ${sql({
      course_id: params.id,
      category_id: d.category_id,
      number,
      title: d.title ?? null,
      max_score: d.max_score,
      weight: d.weight ?? 1,
      held_on: d.held_on ?? null,
      description: d.description ?? null,
      is_published: d.is_published ?? true,
      created_by: user.id,
    })}
    returning id, number`;
  await logActivity(user.id, "assessment_create", "assessment", a.id);
  await emit({ scope: "assessments", course_id: params.id, ids: [a.id] });
  return a;
}, ["teacher"]);
