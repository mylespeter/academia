import { z } from "zod";
import { route, body, bad, forbidden, notFound, uuid } from "@/lib/api";
import { sql } from "@/lib/db";
import { emitGroups, groupAccess, notifyMany } from "@/lib/groups";

const patchSchema = z.object({
  // Réponse d'un membre à la convocation
  rsvp: z.enum(["yes", "no", "maybe"]).optional(),
  // Appel (chef, secrétaire, enseignant)
  attendance: z.array(z.object({ student_id: uuid, present: z.boolean().nullable() })).max(500).optional(),
  // Modification (chef, sous-chef, enseignant)
  title: z.string().trim().min(1).max(160).optional(),
  starts_at: z.string().min(1).optional(),
  duration_minutes: z.number().int().min(5).max(1440).optional(),
  location: z.string().trim().max(300).nullable().optional(),
  note: z.string().trim().max(2000).nullable().optional(),
  status: z.enum(["planned", "done", "cancelled"]).optional(),
  tz: z.string().max(64).optional(),
});

function localDate(d: Date, tz?: string) {
  try {
    return d.toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: tz || "Africa/Lubumbashi" });
  } catch {
    return d.toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
  }
}

export const PATCH = route(async (req, { user, params }) => {
  const a = await groupAccess(user, params.id);
  const g = a.group;
  const [mt] = await sql`select * from work_group_meetings where id = ${params.mid} and group_id = ${g.id}`;
  if (!mt) throw notFound("Rencontre introuvable");
  const d = await body(req, patchSchema);

  if (d.rsvp) {
    if (!a.role) throw forbidden("Seuls les membres du groupe peuvent répondre");
    if (mt.status !== "planned") throw bad("Cette rencontre n'est plus ouverte");
    await sql`
      insert into work_group_attendance (meeting_id, student_id, rsvp) values (${mt.id}, ${user.id}, ${d.rsvp})
      on conflict (meeting_id, student_id) do update set rsvp = excluded.rsvp, updated_at = now()`;
  }

  if (d.attendance) {
    if (!a.canCall) throw forbidden("Seuls le chef, le secrétaire et l'enseignant font l'appel");
    const members = new Set((await sql`select student_id from work_group_members where group_id = ${g.id}`).map((r) => r.student_id as string));
    const rows = d.attendance.filter((x) => members.has(x.student_id)).map((x) => ({ meeting_id: mt.id as string, student_id: x.student_id, present: x.present }));
    if (rows.length) {
      await sql`
        insert into work_group_attendance ${sql(rows, "meeting_id", "student_id", "present")}
        on conflict (meeting_id, student_id) do update set present = excluded.present, updated_at = now()`;
    }
  }

  const edits = d.title !== undefined || d.starts_at !== undefined || d.duration_minutes !== undefined || d.location !== undefined || d.note !== undefined || d.status !== undefined;
  if (edits) {
    // Clôturer après l'appel : autorisé à qui fait l'appel ; le reste au chef / sous-chef / enseignant
    const onlyDone = d.status === "done" && d.title === undefined && d.starts_at === undefined && d.duration_minutes === undefined && d.location === undefined && d.note === undefined;
    if (!(a.canMeet || (onlyDone && a.canCall))) throw forbidden("Seul le chef de groupe peut modifier la rencontre");
    const at = d.starts_at ? new Date(d.starts_at) : null;
    if (at && Number.isNaN(+at)) throw bad("Date invalide");
    await sql`
      update work_group_meetings set
        title = coalesce(${d.title ?? null}, title),
        starts_at = coalesce(${at}, starts_at),
        duration_minutes = coalesce(${d.duration_minutes ?? null}, duration_minutes),
        location = ${d.location === undefined ? sql`location` : d.location || null},
        note = ${d.note === undefined ? sql`note` : d.note || null},
        status = coalesce(${d.status ?? null}, status),
        updated_at = now()
      where id = ${mt.id}`;
    const moved = at && +at !== +new Date(mt.starts_at as string);
    if (d.status === "cancelled" || moved) {
      const members = await sql`select student_id from work_group_members where group_id = ${g.id} and student_id <> ${user.id}`;
      await notifyMany(
        members.map((x) => ({
          user_id: x.student_id as string,
          type: "meeting",
          title: d.status === "cancelled" ? `Rencontre annulée · ${g.name}` : `Rencontre déplacée · ${g.name}`,
          body: d.status === "cancelled" ? (d.title ?? mt.title) : `${d.title ?? mt.title} — ${localDate(at!, d.tz)}`,
          link: `/groups/${g.id}`,
        }))
      );
    }
  }

  await emitGroups({ group_ids: [g.id], grouping_id: g.grouping_id });
  return { ok: true };
});

export const DELETE = route(async (_req, { user, params }) => {
  const a = await groupAccess(user, params.id);
  if (!a.canMeet) throw forbidden();
  await sql`delete from work_group_meetings where id = ${params.mid} and group_id = ${a.group.id}`;
  await emitGroups({ group_ids: [a.group.id], grouping_id: a.group.grouping_id });
  return { ok: true };
});
