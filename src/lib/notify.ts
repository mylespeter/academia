import "server-only";
import { sql } from "./db";
import { emit } from "./realtime-server";
import { pushLater } from "./push";

/** Crée une notification pour chaque utilisateur (sans doublon non lu). */
export async function notify(userIds: string[], n: { title: string; body?: string; link?: string; type?: string }) {
  const ids = Array.from(new Set(userIds.filter(Boolean)));
  if (!ids.length) return;
  const rows = ids.map((user_id) => ({
    user_id,
    type: n.type ?? "info",
    title: n.title,
    body: n.body ?? null,
    link: n.link ?? null,
  }));
  // Pas de doublons : une notification identique encore non lue est remplacée
  // (ex. une copie corrigée puis ré-enregistrée → une seule « Copie corrigée »).
  await sql`
    delete from notifications
    where user_id in ${sql(ids)} and read_at is null and title = ${n.title}
      and link is not distinct from ${n.link ?? null}`;
  for (let i = 0; i < rows.length; i += 500) {
    await sql`insert into notifications ${sql(rows.slice(i, i + 500), "user_id", "type", "title", "body", "link")}`;
  }
  await emit({ scope: "notifications", user_ids: ids });
  // Notification push sur les appareils abonnés (envoyée après la réponse)
  pushLater(ids, { title: n.title, body: n.body, url: n.link, tag: n.link ?? n.title });
}

/** Identifiants des étudiants inscrits à un cours. */
export async function courseStudentIds(courseId: string) {
  const r = await sql`select student_id from enrollments where course_id = ${courseId}`;
  return r.map((x) => x.student_id as string);
}
