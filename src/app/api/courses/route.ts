import { z } from "zod";
import { route, body, defined } from "@/lib/api";
import { sql, logActivity } from "@/lib/db";
import { emit } from "@/lib/realtime-server";
import { courseSchema } from "@/lib/schemas";


export const GET = route(async (req, { user }) => {
  const scope = req.nextUrl.searchParams.get("scope");
  const filter =
    user.role === "admin" && scope !== "mine"
      ? sql``
      : user.role === "student" || scope === "enrolled"
        ? sql`where exists (select 1 from enrollments e where e.course_id = c.id and e.student_id = ${user.id})`
        : sql`where exists (select 1 from course_teachers t where t.course_id = c.id and t.user_id = ${user.id})`;
  return sql`
    select c.*,
      (select count(*)::int from enrollments e where e.course_id = c.id) as students_count,
      (select count(*)::int from assessments a where a.course_id = c.id) as assessments_count,
      (select count(*)::int from exams x where x.course_id = c.id) as exams_count,
      coalesce((select json_agg(json_build_object('id', u.id, 'name', u.first_name || ' ' || u.last_name, 'title', u.title) order by u.last_name)
        from course_teachers t join users u on u.id = t.user_id where t.course_id = c.id), '[]') as teachers
    from courses c ${filter}
    order by c.is_active desc, c.name`;
});

export const POST = route(async (req, { user }) => {
  const d = await body(req, courseSchema.extend({ teacher_ids: z.array(z.string().uuid()).optional() }));
  const { teacher_ids, ...fields } = d;
  const [c] = await sql`insert into courses ${sql(defined({ ...fields, created_by: user.id }))} returning id`;
  const teachers = new Set(teacher_ids ?? []);
  if (user.role === "teacher") teachers.add(user.id);
  if (teachers.size) await sql`insert into course_teachers ${sql([...teachers].map((t) => ({ course_id: c.id, user_id: t })))} on conflict do nothing`;
  await logActivity(user.id, "course_create", "course", c.id, { code: d.code });
  await emit({ scope: "courses", ids: [c.id] });
  return { id: c.id };
}, ["teacher"]);
