import { z } from "zod";
import { route, body, bad, notFound } from "@/lib/api";
import { sql, logActivity } from "@/lib/db";
import { hashPassword, passwordIssues } from "@/lib/auth";
import { checkEmailDomain, userColumns, userFields } from "@/lib/users";
import { publicUrl } from "@/lib/storage";
import { emit } from "@/lib/realtime-server";

export const GET = route(async (_req, { params }) => {
  const [u] = await sql`select ${userColumns()} from users u where u.id = ${params.id}`;
  if (!u) throw notFound("Utilisateur introuvable");
  const courses = await sql`
    select c.id, c.code, c.name, 'student' as as_role from enrollments e join courses c on c.id = e.course_id where e.student_id = ${params.id}
    union all
    select c.id, c.code, c.name, 'teacher' from course_teachers t join courses c on c.id = t.course_id where t.user_id = ${params.id}`;
  return { ...u, avatar_url: publicUrl(u.avatar_path), courses };
}, ["teacher"]);

export const PATCH = route(async (req, { params, user }) => {
  const d = await body(req, z.object({ ...userFields, password: z.string().max(200).optional() }));
  if (d.email) await checkEmailDomain(d.email);
  if (params.id === user.id && (d.role && d.role !== "admin" || d.is_active === false)) throw bad("Vous ne pouvez pas retirer vos propres droits d'administrateur");
  const { password, ...rest } = d;
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rest)) if (v !== undefined) patch[k] = v;
  if (password) {
    const issue = passwordIssues(password);
    if (issue) throw bad(issue);
    patch.password_hash = await hashPassword(password);
    patch.failed_logins = 0;
    patch.locked_until = null;
  }
  if (!Object.keys(patch).length) return { ok: true };
  const r = await sql`update users set ${sql(patch)} where id = ${params.id} returning id`;
  if (!r.length) throw notFound();
  if (patch.is_active === false || password) await sql`update sessions set revoked_at = now() where user_id = ${params.id} and revoked_at is null`;
  await logActivity(user.id, "user_update", "user", params.id, Object.keys(patch));
  await emit({ scope: "users", ids: [params.id] });
  return { ok: true };
}, ["admin"]);

export const DELETE = route(async (_req, { params, user }) => {
  if (params.id === user.id) throw bad("Vous ne pouvez pas supprimer votre propre compte");
  await sql`delete from users where id = ${params.id}`;
  await logActivity(user.id, "user_delete", "user", params.id);
  await emit({ scope: "users", ids: [params.id] });
  return { ok: true };
}, ["admin"]);
