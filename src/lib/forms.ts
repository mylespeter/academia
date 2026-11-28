import "server-only";
import { sql } from "./db";
import type { SessionUser } from "./auth";
import { canManageCourse, forbidden, notFound } from "./api";

export async function loadForm(id: string) {
  const [f] = await sql`
    select f.*, c.code as course_code, c.name as course_name,
      u.first_name || ' ' || u.last_name as author_name
    from forms f left join courses c on c.id = f.course_id left join users u on u.id = f.created_by
    where f.id = ${id}`;
  if (!f) throw notFound("Formulaire introuvable");
  return f;
}

export async function canEditForm(user: SessionUser, f: { created_by: string | null; course_id: string | null }) {
  if (user.role === "admin") return true;
  if (user.role !== "teacher") return false;
  if (f.created_by === user.id) return true;
  return f.course_id ? canManageCourse(user, f.course_id) : false;
}

/** Le formulaire est-il destiné à cet utilisateur ? */
export async function isAudience(user: SessionUser, f: { audience: string; course_id: string | null; status: string }) {
  if (f.status === "draft") return false;
  if (user.role === "admin") return true;
  if (f.audience === "all") return true;
  if (f.audience === "students") {
    if (user.role !== "student") return false;
    if (!f.course_id) return true;
  }
  if (f.audience === "teachers") return user.role === "teacher";
  if (f.course_id) {
    if (user.role === "student") {
      const r = await sql`select 1 from enrollments where course_id = ${f.course_id} and student_id = ${user.id}`;
      return r.length > 0;
    }
    return canManageCourse(user, f.course_id);
  }
  return false;
}

export async function assertEditable(user: SessionUser, id: string) {
  const f = await loadForm(id);
  if (!(await canEditForm(user, f))) throw forbidden();
  return f;
}

export function formWindow(f: { status: string; opens_at: Date | string | null; closes_at: Date | string | null }, now = new Date()) {
  if (f.status === "draft") return "draft" as const;
  if (f.status === "closed") return "closed" as const;
  if (f.opens_at && new Date(f.opens_at) > now) return "upcoming" as const;
  if (f.closes_at && new Date(f.closes_at) < now) return "closed" as const;
  return "open" as const;
}
