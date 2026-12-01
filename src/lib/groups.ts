import "server-only";
import { sql } from "./db";
import { canManageCourse, forbidden, notFound } from "./api";
import { publicUrl } from "./storage";
import { emit } from "./realtime-server";
import { pushLater } from "./push";
import type { SessionUser } from "./auth";
import type { GroupRole } from "./groups-shared";

export type MyRole = GroupRole | "member" | null;

/** Contexte d'accès à un groupe : qui est l'utilisateur pour ce groupe ? */
export async function groupAccess(user: SessionUser, groupId: string) {
  const [g] = await sql`
    select g.*, gp.title as grouping_title, gp.course_id, gp.is_published, c.code as course_code, c.name as course_name, c.color as course_color
    from work_groups g
    join work_groupings gp on gp.id = g.grouping_id
    join courses c on c.id = gp.course_id
    where g.id = ${groupId}`;
  if (!g) throw notFound("Groupe introuvable");
  const manager = await canManageCourse(user, g.course_id as string);
  let role: MyRole = null;
  if (g.leader_id === user.id) role = "leader";
  else if (g.deputy_id === user.id) role = "deputy";
  else if (g.secretary_id === user.id) role = "secretary";
  else {
    const m = await sql`select 1 from work_group_members where group_id = ${groupId} and student_id = ${user.id}`;
    if (m.length) role = "member";
  }
  if (!manager && (!role || !g.is_published)) throw forbidden("Vous ne faites pas partie de ce groupe");
  return {
    group: g,
    manager,
    role,
    /** Chef, sous-chef, secrétaire (et enseignant) : peuvent laisser un mot. */
    canPost: manager || role === "leader" || role === "deputy" || role === "secretary",
    /** Convocation des rencontres : chef (et sous-chef) ou enseignant. */
    canMeet: manager || role === "leader" || role === "deputy",
    /** Appel (cocher la présence) : chef, sous-chef ou enseignant. */
    canCall: manager || role === "leader" || role === "deputy",
  };
}

/** Accès en gestion à un groupement (enseignant du cours ou admin). */
export async function groupingForManager(user: SessionUser, groupingId: string) {
  const [gp] = await sql`
    select gp.*, c.code as course_code, c.name as course_name, c.color as course_color, c.promotion as course_promotion
    from work_groupings gp join courses c on c.id = gp.course_id where gp.id = ${groupingId}`;
  if (!gp) throw notFound("Groupement introuvable");
  if (!(await canManageCourse(user, gp.course_id as string))) throw forbidden("Vous ne gérez pas ce cours");
  return gp;
}

/**
 * Remet les rôles en cohérence après un changement de membres :
 * le chef est obligatoire (premier membre par défaut), les autres rôles doivent être membres.
 */
export async function fixRoles(groupIds: string[]) {
  const ids = Array.from(new Set(groupIds.filter(Boolean)));
  if (!ids.length) return;
  // 1. Chef : reste s'il est encore membre, sinon le premier membre
  await sql`
    update work_groups g set leader_id = coalesce(
      (select m.student_id from work_group_members m where m.group_id = g.id and m.student_id = g.leader_id),
      (select m.student_id from work_group_members m where m.group_id = g.id order by m.position, m.student_id limit 1)
    )
    where g.id in ${sql(ids)}`;
  // 2. Sous-chef et secrétaire : doivent être membres et différents du chef
  await sql`
    update work_groups g set
      deputy_id = (select m.student_id from work_group_members m where m.group_id = g.id and m.student_id = g.deputy_id and m.student_id is distinct from g.leader_id),
      secretary_id = (select m.student_id from work_group_members m where m.group_id = g.id and m.student_id = g.secretary_id and m.student_id is distinct from g.leader_id)
    where g.id in ${sql(ids)}`;
}

/** Membres d'un ou plusieurs groupes. */
export async function membersOf(groupIds: string[]) {
  if (!groupIds.length) return [];
  const rows = await sql`
    select m.group_id, m.position, u.id, u.full_name, u.first_name, u.matricule, u.email, u.phone, u.promotion, u.avatar_path, u.last_seen_at
    from work_group_members m join users u on u.id = m.student_id
    where m.group_id in ${sql(groupIds)}
    order by m.position, u.full_name`;
  return rows.map((r) => ({ ...r, avatar_url: publicUrl(r.avatar_path as string | null) }));
}

/** Notifications groupées : une seule écriture et un seul signal temps réel. */
export async function notifyMany(items: { user_id: string; title: string; body?: string | null; link?: string | null; type?: string }[]) {
  const rows = items.filter((i) => i.user_id).map((i) => ({ user_id: i.user_id, type: i.type ?? "info", title: i.title, body: i.body ?? null, link: i.link ?? null }));
  if (!rows.length) return;
  const ids = Array.from(new Set(rows.map((r) => r.user_id)));
  // Pas de doublon non lu (même titre et même lien)
  await sql`
    delete from notifications n using (select * from jsonb_to_recordset(${sql.json(rows as never)}) as x(user_id uuid, title text, link text)) x
    where n.user_id = x.user_id and n.read_at is null and n.title = x.title and n.link is not distinct from x.link`;
  for (let i = 0; i < rows.length; i += 500) {
    await sql`insert into notifications ${sql(rows.slice(i, i + 500), "user_id", "type", "title", "body", "link")}`;
  }
  await emit({ scope: "notifications", user_ids: ids });
  // Push : regroupé par contenu identique (un envoi par message)
  const byMsg = new Map<string, { ids: string[]; r: (typeof rows)[number] }>();
  for (const r of rows) {
    const k = `${r.title}|${r.body}|${r.link}`;
    (byMsg.get(k) || byMsg.set(k, { ids: [], r }).get(k)!).ids.push(r.user_id);
  }
  for (const { ids: u, r } of byMsg.values()) pushLater(u, { title: r.title, body: r.body, url: r.link, tag: r.link ?? r.title });
}

/** Signal temps réel pour les groupes (les pages concernées se rechargent). */
export function emitGroups(s: { grouping_id?: string; group_ids?: string[]; course_id?: string; user_ids?: string[] }) {
  return emit({ scope: "groups", ids: s.group_ids, grouping_id: s.grouping_id, course_id: s.course_id ?? null, user_ids: s.user_ids });
}
