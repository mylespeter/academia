import { z } from "zod";
import { route, body, assertCourse } from "@/lib/api";
import { sql } from "@/lib/db";
import { emit } from "@/lib/realtime-server";
import { publicUrl } from "@/lib/storage";

/** Étudiants inscrits au cours (avec total des cotes). */
export const GET = route(async (_req, { params, user }) => {
  await assertCourse(user, params.id);
  const rows = await sql`
    select u.id, u.username, u.matricule, u.email, u.first_name, u.middle_name, u.last_name, u.full_name, u.gender,
           u.promotion, u.avatar_path, u.last_seen_at, u.is_active, e.created_at as enrolled_at,
           coalesce(sum(g.score), 0)::float as total_score,
           coalesce(sum(a.max_score) filter (where g.id is not null), 0)::float as total_max,
           count(g.id) filter (where g.score is not null or g.is_absent)::int as graded_count
    from enrollments e
    join users u on u.id = e.student_id
    left join assessments a on a.course_id = e.course_id
    left join grades g on g.assessment_id = a.id and g.student_id = u.id
    where e.course_id = ${params.id}
    group by u.id, e.created_at
    order by u.last_name, u.middle_name, u.first_name`;
  return rows.map((r) => ({ ...r, avatar_url: publicUrl(r.avatar_path) }));
}, ["teacher"]);

/** Inscription : { student_ids } ou { promotion } (tous les étudiants d'une promotion). */
export const POST = route(async (req, { params, user }) => {
  await assertCourse(user, params.id);
  const d = await body(req, z.object({ student_ids: z.array(z.string().uuid()).optional(), promotion: z.string().max(80).optional() }));
  let ids = d.student_ids ?? [];
  if (d.promotion) {
    const r = await sql`select id from users where role = 'student' and is_active and lower(promotion) = lower(${d.promotion})`;
    ids = [...ids, ...r.map((x) => x.id as string)];
  }
  if (!ids.length) return { added: 0 };
  const students = await sql`select id from users where id in ${sql(ids)} and role = 'student'`;
  if (!students.length) return { added: 0 };
  const r = await sql`
    insert into enrollments ${sql(students.map((s) => ({ course_id: params.id, student_id: s.id })))}
    on conflict do nothing returning student_id`;
  await emit({ scope: "courses", ids: [params.id], course_id: params.id });
  return { added: r.length };
}, ["teacher"]);

export const DELETE = route(async (req, { params, user }) => {
  await assertCourse(user, params.id);
  const d = await body(req, z.object({ student_ids: z.array(z.string().uuid()).min(1) }));
  const r = await sql`delete from enrollments where course_id = ${params.id} and student_id in ${sql(d.student_ids)} returning student_id`;
  await emit({ scope: "courses", ids: [params.id], course_id: params.id });
  return { removed: r.length };
}, ["teacher"]);
