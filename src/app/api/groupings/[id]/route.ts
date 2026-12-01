import { z } from "zod";
import { route, body } from "@/lib/api";
import { sql, logActivity } from "@/lib/db";
import { publicUrl } from "@/lib/storage";
import { emitGroups, groupingForManager, membersOf, notifyMany } from "@/lib/groups";

/** Détail d'un groupement (gestion) : groupes, membres, rôles, étudiants non répartis. */
export const GET = route(async (_req, { user, params }) => {
  const gp = await groupingForManager(user, params.id);
  // Lectures en parallèle
  const [groups, unassigned, evaluations] = await Promise.all([
    sql`
      select g.id, g.name, g.position, g.leader_id, g.deputy_id, g.secretary_id,
        (select count(*)::int from work_group_messages ms where ms.group_id = g.id) as messages,
        (select count(*)::int from work_group_meetings mt where mt.group_id = g.id and mt.status <> 'cancelled') as meetings,
        (select min(mt.starts_at) from work_group_meetings mt where mt.group_id = g.id and mt.status = 'planned' and mt.starts_at > now()) as next_meeting_at
      from work_groups g where g.grouping_id = ${gp.id} order by g.position, g.name`,
    sql`
      select u.id, u.full_name, u.matricule, u.email, u.avatar_path
      from enrollments e join users u on u.id = e.student_id
      where e.course_id = ${gp.course_id} and u.role = 'student' and u.is_active
        and not exists (select 1 from work_group_members m where m.grouping_id = ${gp.id} and m.student_id = u.id)
      order by u.full_name`,
    // Évaluations du groupement (avec leurs cases) : totaux par membre
    sql`
      select a.id, coalesce(a.title, gc.name || ' N°' || a.number) as label, a.max_score, a.is_published, gc.color as category_color,
        coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'label', c.label, 'max_score', c.max_score) order by c.position, c.created_at)
          from assessment_criteria c where c.assessment_id = a.id), '[]'::jsonb) as criteria,
        (select count(*)::int from grades g where g.assessment_id = a.id and (g.score is not null or g.is_absent)) as graded_count
      from assessments a join grade_categories gc on gc.id = a.category_id
      where a.grouping_id = ${gp.id} order by a.created_at`,
  ]);
  const [members, scores] = await Promise.all([
    membersOf(groups.map((g) => g.id as string)),
    evaluations.length
      ? sql`select assessment_id, student_id, score, is_absent from grades where assessment_id in ${sql(evaluations.map((e) => e.id as string))}`
      : Promise.resolve([]),
  ]);
  return {
    grouping: gp,
    evaluations,
    scores,
    groups: groups.map((g) => ({ ...g, members: members.filter((m) => m.group_id === g.id) })),
    unassigned: unassigned.map((u) => ({ ...u, avatar_url: publicUrl(u.avatar_path as string | null) })),
  };
}, ["teacher"]);

/** Titre, description, visibilité pour les étudiants. */
export const PATCH = route(async (req, { user, params }) => {
  const gp = await groupingForManager(user, params.id);
  const d = await body(
    req,
    z.object({
      title: z.string().trim().min(1).max(160).optional(),
      description: z.string().trim().max(2000).nullable().optional(),
      is_published: z.boolean().optional(),
    })
  );
  await sql`
    update work_groupings set
      title = coalesce(${d.title ?? null}, title),
      description = ${d.description === undefined ? sql`description` : d.description},
      is_published = coalesce(${d.is_published ?? null}, is_published),
      updated_at = now()
    where id = ${gp.id}`;
  const students = await sql`select student_id, group_id from work_group_members where grouping_id = ${gp.id}`;
  if (d.is_published && !gp.is_published) {
    await notifyMany(
      students.map((s) => ({ user_id: s.student_id as string, title: `Groupe de travail : ${d.title ?? gp.title}`, body: "Votre groupe est disponible.", link: `/groups/${s.group_id}` }))
    );
  }
  await emitGroups({ grouping_id: gp.id, course_id: gp.course_id, user_ids: students.map((s) => s.student_id as string) });
  return { ok: true };
}, ["teacher"]);

export const DELETE = route(async (_req, { user, params }) => {
  const gp = await groupingForManager(user, params.id);
  const students = await sql`select student_id from work_group_members where grouping_id = ${gp.id}`;
  await sql`delete from work_groupings where id = ${gp.id}`;
  await logActivity(user.id, "grouping_delete", "grouping", gp.id, { title: gp.title });
  await emitGroups({ grouping_id: gp.id, course_id: gp.course_id, user_ids: students.map((s) => s.student_id as string) });
  return { ok: true };
}, ["teacher"]);
