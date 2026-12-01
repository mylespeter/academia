import { z } from "zod";
import { route, body, forbidden, notFound, searchParams, uuid } from "@/lib/api";
import { sql } from "@/lib/db";
import { emitGroups, groupAccess, notifyMany } from "@/lib/groups";

/** Mot du bureau (chef, sous-chef, secrétaire ou enseignant) à tous les membres. */
export const POST = route(async (req, { user, params }) => {
  const a = await groupAccess(user, params.id);
  if (!a.canPost) throw forbidden("Seuls le chef, le sous-chef et le secrétaire peuvent laisser un mot");
  const { body: text } = await body(req, z.object({ body: z.string().trim().min(1).max(2000) }));
  const g = a.group;
  const [m] = await sql`insert into work_group_messages (group_id, author_id, body) values (${g.id}, ${user.id}, ${text}) returning id, created_at`;
  const members = await sql`select student_id from work_group_members where group_id = ${g.id} and student_id <> ${user.id}`;
  await notifyMany(
    members.map((x) => ({
      user_id: x.student_id as string,
      title: `Nouveau mot · ${g.name}`,
      body: `${user.full_name} : ${text.length > 120 ? text.slice(0, 117) + "…" : text}`,
      link: `/groups/${g.id}`,
    }))
  );
  await emitGroups({ group_ids: [g.id], grouping_id: g.grouping_id });
  return m;
});

/** Supprime un mot (son auteur ou l'enseignant). */
export const DELETE = route(async (req, { user, params }) => {
  const a = await groupAccess(user, params.id);
  const mid = uuid.parse(searchParams(req).get("id"));
  const [m] = await sql`select author_id from work_group_messages where id = ${mid} and group_id = ${a.group.id}`;
  if (!m) throw notFound("Message introuvable");
  if (!a.manager && m.author_id !== user.id) throw forbidden();
  await sql`delete from work_group_messages where id = ${mid}`;
  await emitGroups({ group_ids: [a.group.id], grouping_id: a.group.grouping_id });
  return { ok: true };
});
