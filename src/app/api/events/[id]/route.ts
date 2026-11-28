import { route, body, forbidden, notFound, canManageCourse, bad } from "@/lib/api";
import { sql } from "@/lib/db";
import { emit } from "@/lib/realtime-server";
import { eventSchema } from "@/lib/schemas";
import type { SessionUser } from "@/lib/auth";

async function editable(id: string, user: SessionUser) {
  const [e] = await sql`select * from events where id = ${id}`;
  if (!e) throw notFound("Événement introuvable");
  const ok = user.role === "admin" || e.created_by === user.id || (e.course_id && (await canManageCourse(user, e.course_id)));
  if (!ok) throw forbidden();
  return e;
}

export const PATCH = route(async (req, { params, user }) => {
  const e = await editable(params.id, user);
  const d = await body(req, eventSchema.partial());
  const patch = Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined));
  const s = (patch.starts_at as Date) ?? e.starts_at;
  const en = (patch.ends_at as Date) ?? e.ends_at;
  if (new Date(en) < new Date(s)) throw bad("La fin doit être après le début");
  if (Object.keys(patch).length) await sql`update events set ${sql(patch)} where id = ${params.id}`;
  await emit({ scope: "events", ids: [params.id], course_id: e.course_id });
  return { ok: true };
}, ["teacher"]);

export const DELETE = route(async (_req, { params, user }) => {
  const e = await editable(params.id, user);
  await sql`delete from events where id = ${params.id}`;
  await emit({ scope: "events", ids: [params.id], course_id: e.course_id });
  return { ok: true };
}, ["teacher"]);
