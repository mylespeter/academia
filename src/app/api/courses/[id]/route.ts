import { route, body, notFound, forbidden, assertCourse, defined } from "@/lib/api";
import { sql, logActivity } from "@/lib/db";
import { emit } from "@/lib/realtime-server";
import { courseSchema } from "@/lib/schemas";

export const GET = route(async (_req, { params, user }) => {
  const [c] = await sql`
    select c.*,
      (select count(*)::int from enrollments e where e.course_id = c.id) as students_count,
      coalesce((select json_agg(json_build_object('id', u.id, 'name', u.first_name || ' ' || u.last_name, 'title', u.title, 'email', u.email) order by u.last_name)
        from course_teachers t join users u on u.id = t.user_id where t.course_id = c.id), '[]') as teachers
    from courses c where c.id = ${params.id}`;
  if (!c) throw notFound("Cours introuvable");
  if (user.role === "student") {
    const e = await sql`select 1 from enrollments where course_id = ${params.id} and student_id = ${user.id}`;
    if (!e.length) throw forbidden();
  } else if (user.role === "teacher") {
    await assertCourse(user, params.id);
  }
  return c;
});

export const PATCH = route(async (req, { params, user }) => {
  await assertCourse(user, params.id);
  const d = await body(req, courseSchema.partial());
  const patch = defined(d);
  if (Object.keys(patch).length) await sql`update courses set ${sql(patch)} where id = ${params.id}`;
  await logActivity(user.id, "course_update", "course", params.id);
  await emit({ scope: "courses", ids: [params.id], course_id: params.id });
  return { ok: true };
}, ["teacher"]);

export const DELETE = route(async (_req, { params, user }) => {
  await sql`delete from courses where id = ${params.id}`;
  await logActivity(user.id, "course_delete", "course", params.id);
  await emit({ scope: "courses", ids: [params.id] });
  return { ok: true };
}, ["admin"]);
