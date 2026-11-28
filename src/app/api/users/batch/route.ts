import { z } from "zod";
import { route, body, bad, forbidden, assertCourse } from "@/lib/api";
import { sql, getSetting, logActivity } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { emit } from "@/lib/realtime-server";

/** Actions groupées sur une sélection d'utilisateurs. */
export const POST = route(async (req, { user }) => {
  const d = await body(
    req,
    z.object({
      action: z.enum(["activate", "deactivate", "delete", "reset_password", "set_role", "set_promotion", "enroll", "unenroll", "assign_teacher", "force_password_change"]),
      ids: z.array(z.string().uuid()).min(1).max(5000),
      role: z.enum(["admin", "teacher", "student"]).optional(),
      promotion: z.string().max(80).nullable().optional(),
      course_id: z.string().uuid().optional(),
      password: z.string().max(200).optional(),
    })
  );
  const isAdmin = user.role === "admin";
  if (!isAdmin && !["enroll", "unenroll"].includes(d.action)) throw forbidden();
  const ids = d.ids.filter((i) => i !== user.id || ["enroll", "unenroll", "set_promotion"].includes(d.action));
  let affected = 0;

  switch (d.action) {
    case "activate":
    case "deactivate": {
      const r = await sql`update users set is_active = ${d.action === "activate"} where id in ${sql(ids)} returning id`;
      if (d.action === "deactivate") await sql`update sessions set revoked_at = now() where user_id in ${sql(ids)} and revoked_at is null`;
      affected = r.length;
      break;
    }
    case "delete": {
      const r = await sql`delete from users where id in ${sql(ids)} returning id`;
      affected = r.length;
      break;
    }
    case "reset_password": {
      const sec = await getSetting<{ default_password?: string }>("security");
      const pw = d.password || sec.default_password;
      if (!pw) throw bad("Aucun mot de passe par défaut défini");
      const h = await hashPassword(pw);
      const r = await sql`update users set password_hash = ${h}, must_change_password = true, failed_logins = 0, locked_until = null where id in ${sql(ids)} returning id`;
      await sql`update sessions set revoked_at = now() where user_id in ${sql(ids)} and revoked_at is null`;
      affected = r.length;
      break;
    }
    case "force_password_change": {
      const r = await sql`update users set must_change_password = true where id in ${sql(ids)} returning id`;
      affected = r.length;
      break;
    }
    case "set_role": {
      if (!d.role) throw bad("Rôle requis");
      const r = await sql`update users set role = ${d.role} where id in ${sql(ids)} returning id`;
      affected = r.length;
      break;
    }
    case "set_promotion": {
      const r = await sql`update users set promotion = ${d.promotion || null} where id in ${sql(ids)} returning id`;
      affected = r.length;
      break;
    }
    case "enroll":
    case "unenroll": {
      if (!d.course_id) throw bad("Cours requis");
      await assertCourse(user, d.course_id);
      if (d.action === "enroll") {
        const students = await sql`select id from users where id in ${sql(ids)} and role = 'student'`;
        if (students.length) {
          const r = await sql`insert into enrollments ${sql(students.map((s) => ({ course_id: d.course_id!, student_id: s.id })))} on conflict do nothing returning student_id`;
          affected = r.length;
        }
      } else {
        const r = await sql`delete from enrollments where course_id = ${d.course_id} and student_id in ${sql(ids)} returning student_id`;
        affected = r.length;
      }
      await emit({ scope: "courses", ids: [d.course_id] });
      break;
    }
    case "assign_teacher": {
      if (!d.course_id) throw bad("Cours requis");
      const teachers = await sql`select id from users where id in ${sql(ids)} and role in ('teacher','admin')`;
      if (teachers.length) {
        const r = await sql`insert into course_teachers ${sql(teachers.map((t) => ({ course_id: d.course_id!, user_id: t.id })))} on conflict do nothing returning user_id`;
        affected = r.length;
      }
      await emit({ scope: "courses", ids: [d.course_id] });
      break;
    }
  }
  await logActivity(user.id, `users_${d.action}`, "user", undefined, { count: affected });
  await emit({ scope: "users", ids });
  return { ok: true, affected };
}, ["teacher"]);

/** Traitement potentiellement long : délai étendu (Vercel). */
export const maxDuration = 60;
