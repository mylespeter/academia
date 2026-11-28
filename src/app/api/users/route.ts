import { z } from "zod";
import { route, body, bad, defined } from "@/lib/api";
import { sql, getSetting, logActivity } from "@/lib/db";
import { hashPassword, passwordIssues } from "@/lib/auth";
import { checkEmailDomain, uniqueUsername, userColumns, userFields } from "@/lib/users";
import { publicUrl } from "@/lib/storage";
import { emit } from "@/lib/realtime-server";

export const GET = route(async (req, { user }) => {
  const role = req.nextUrl.searchParams.get("role");
  const courseId = req.nextUrl.searchParams.get("course_id");
  // L'enseignant ne voit que les étudiants (pour inscrire / coter)
  const effectiveRole = user.role === "teacher" ? "student" : role;
  const rows = await sql`
    select ${userColumns()},
      (select count(*)::int from enrollments e where e.student_id = u.id) as courses_count,
      (select count(*)::int from course_teachers ct where ct.user_id = u.id) as teaching_count
      ${courseId ? sql`, exists(select 1 from enrollments e where e.student_id = u.id and e.course_id = ${courseId}) as enrolled` : sql``}
    from users u
    where true ${effectiveRole ? sql`and u.role = ${effectiveRole}` : sql``}
    order by u.last_name, u.middle_name, u.first_name`;
  return rows.map((r) => ({ ...r, avatar_url: publicUrl(r.avatar_path) }));
}, ["teacher"]);

export const POST = route(async (req, { user }) => {
  const d = await body(
    req,
    z.object({
      ...userFields,
      first_name: z.string().trim().min(1, "requis").max(80),
      last_name: z.string().trim().min(1, "requis").max(80),
      password: z.string().max(200).optional(),
      course_ids: z.array(z.string().uuid()).optional(),
    })
  );
  await checkEmailDomain(d.email);
  const sec = await getSetting<{ default_password?: string }>("security");
  const password = d.password || sec.default_password || "Changeme@123";
  const issue = passwordIssues(password);
  if (issue) throw bad(issue);
  const username = d.username || (await uniqueUsername(d.email ? d.email.split("@")[0] : `${d.first_name}.${d.last_name}`));
  const { course_ids, password: _p, ...fields } = d;
  void _p;
  const [u] = await sql`
    insert into users ${sql(defined({
      ...fields,
      username,
      role: d.role ?? "student",
      password_hash: await hashPassword(password),
      must_change_password: d.must_change_password ?? true,
      created_by: user.id,
    } as Record<string, unknown>))}
    returning id`;
  if (course_ids?.length) {
    const table = (d.role ?? "student") === "teacher" ? "course_teachers" : "enrollments";
    const col = table === "course_teachers" ? "user_id" : "student_id";
    await sql`insert into ${sql(table)} ${sql(course_ids.map((c) => ({ course_id: c, [col]: u.id })))} on conflict do nothing`;
  }
  await logActivity(user.id, "user_create", "user", u.id, { username });
  await emit({ scope: "users", ids: [u.id] });
  return { id: u.id, username };
}, ["admin"]);
