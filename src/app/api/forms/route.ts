import { route, body, assertCourse, managedCourseIds } from "@/lib/api";
import { sql, logActivity } from "@/lib/db";
import { emit } from "@/lib/realtime-server";
import { formSchema } from "@/lib/schemas";
import { formWindow, isAudience } from "@/lib/forms";

export const GET = route(async (req, { user }) => {
  const p = req.nextUrl.searchParams;
  const scope = p.get("scope"); // "respond" → formulaires à remplir
  const courseId = p.get("course_id");

  if (user.role === "student" || scope === "respond") {
    const rows = await sql`
      select f.id, f.title, f.description, f.status, f.opens_at, f.closes_at, f.audience, f.course_id, f.allow_multiple, f.allow_edit, f.is_anonymous,
             c.code as course_code, c.name as course_name,
             (select count(*)::int from form_fields ff where ff.form_id = f.id) as fields_count,
             (select max(r.submitted_at) from form_responses r where r.form_id = f.id and r.user_id = ${user.id}) as my_last_response,
             (select count(*)::int from form_responses r where r.form_id = f.id and r.user_id = ${user.id}) as my_responses
      from forms f left join courses c on c.id = f.course_id
      where f.status <> 'draft'
      order by coalesce(f.closes_at, f.created_at + interval '100 years') asc`;
    const out: Record<string, unknown>[] = [];
    for (const r of rows) if (await isAudience(user, r)) out.push({ ...r, window: formWindow(r) });
    return out;
  }

  const ids = await managedCourseIds(user);
  return sql`
    select f.*, c.code as course_code, c.name as course_name,
      u.first_name || ' ' || u.last_name as author_name,
      (select count(*)::int from form_fields ff where ff.form_id = f.id) as fields_count,
      (select count(*)::int from form_responses r where r.form_id = f.id) as responses_count,
      (select count(distinct r.user_id)::int from form_responses r where r.form_id = f.id) as respondents_count,
      case
        when f.audience = 'course' and f.course_id is not null then (select count(*)::int from enrollments e where e.course_id = f.course_id)
        when f.audience = 'students' and f.course_id is not null then (select count(*)::int from enrollments e where e.course_id = f.course_id)
        when f.audience = 'students' then (select count(*)::int from users where role = 'student' and is_active)
        when f.audience = 'teachers' then (select count(*)::int from users where role = 'teacher' and is_active)
        else (select count(*)::int from users where is_active)
      end as audience_count
    from forms f left join courses c on c.id = f.course_id left join users u on u.id = f.created_by
    where true
      ${ids ? sql`and (f.created_by = ${user.id} or f.course_id in ${sql(ids.length ? ids : ["00000000-0000-0000-0000-000000000000"])})` : sql``}
      ${courseId ? sql`and f.course_id = ${courseId}` : sql``}
    order by f.created_at desc`;
});

export const POST = route(async (req, { user }) => {
  const d = await body(req, formSchema);
  if (d.course_id) await assertCourse(user, d.course_id);
  const [f] = await sql`
    insert into forms ${sql({
      course_id: d.course_id ?? null,
      title: d.title,
      description: d.description ?? null,
      status: "draft",
      opens_at: d.opens_at ?? null,
      closes_at: d.closes_at ?? null,
      audience: d.audience ?? (d.course_id ? "course" : "students"),
      allow_multiple: d.allow_multiple ?? false,
      allow_edit: d.allow_edit ?? true,
      is_anonymous: d.is_anonymous ?? false,
      created_by: user.id,
    })}
    returning id`;
  await logActivity(user.id, "form_create", "form", f.id);
  await emit({ scope: "forms", ids: [f.id] });
  return { id: f.id };
}, ["teacher"]);
