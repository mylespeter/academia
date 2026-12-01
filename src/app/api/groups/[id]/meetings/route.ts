import { z } from "zod";
import { route, body, bad, forbidden } from "@/lib/api";
import { sql } from "@/lib/db";
import { emitGroups, groupAccess, notifyMany } from "@/lib/groups";

const meetingSchema = z.object({
  title: z.string().trim().min(1).max(160),
  starts_at: z.string().min(1),
  duration_minutes: z.number().int().min(5).max(1440).default(60),
  location: z.string().trim().max(300).nullable().optional(),
  note: z.string().trim().max(2000).nullable().optional(),
  /** Fuseau horaire du navigateur : la notification affiche l'heure locale (le serveur est en UTC). */
  tz: z.string().max(64).optional(),
});

function localDate(d: Date, tz?: string) {
  try {
    return d.toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: tz || "Africa/Lubumbashi" });
  } catch {
    return d.toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
  }
}

/** Convocation d'une rencontre (chef, sous-chef ou enseignant). */
export const POST = route(async (req, { user, params }) => {
  const a = await groupAccess(user, params.id);
  if (!a.canMeet) throw forbidden("Seul le chef de groupe (ou son sous-chef) peut convoquer une rencontre");
  const d = await body(req, meetingSchema);
  const at = new Date(d.starts_at);
  if (Number.isNaN(+at)) throw bad("Date invalide");
  if (+at < Date.now() - 60 * 60 * 1000) throw bad("La date de la rencontre est déjà passée");
  const g = a.group;
  const [m] = await sql`
    insert into work_group_meetings (group_id, title, starts_at, duration_minutes, location, note, created_by)
    values (${g.id}, ${d.title}, ${at}, ${d.duration_minutes}, ${d.location || null}, ${d.note || null}, ${user.id})
    returning id`;
  // Le convocateur est présent d'office
  if (user.role === "student") await sql`insert into work_group_attendance (meeting_id, student_id, rsvp) values (${m.id}, ${user.id}, 'yes')`;
  const members = await sql`select student_id from work_group_members where group_id = ${g.id} and student_id <> ${user.id}`;
  await notifyMany(
    members.map((x) => ({
      user_id: x.student_id as string,
      type: "meeting",
      title: `Rencontre convoquée · ${g.name}`,
      body: `${d.title} — ${localDate(at, d.tz)}${d.location ? ` · ${d.location}` : ""}`,
      link: `/groups/${g.id}`,
    }))
  );
  await emitGroups({ group_ids: [g.id], grouping_id: g.grouping_id });
  return m;
});
