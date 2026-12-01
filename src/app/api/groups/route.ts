import { z } from "zod";
import { route, body, bad, assertCourse, managedCourseIds, searchParams, uuid } from "@/lib/api";
import { sql, logActivity } from "@/lib/db";
import { groupNames, orderPeople, splitIntoGroups, type Person } from "@/lib/groups-shared";
import { emitGroups, notifyMany } from "@/lib/groups";

/**
 * GET /api/groups
 *  - personnel : groupements des cours gérés (?course_id= pour filtrer)
 *  - étudiant, ou ?mine=1 : mes groupes (rôle, chef, prochaine rencontre)
 */
export const GET = route(async (req, { user }) => {
  const p = searchParams(req);
  if (user.role === "student" || p.get("mine")) {
    const rows = await sql`
      select g.id, g.name, gp.id as grouping_id, gp.title as grouping_title, c.id as course_id, c.code as course_code, c.name as course_name, c.color as course_color,
        case when g.leader_id = ${user.id} then 'leader' when g.deputy_id = ${user.id} then 'deputy' when g.secretary_id = ${user.id} then 'secretary' else 'member' end as my_role,
        (select count(*)::int from work_group_members x where x.group_id = g.id) as members,
        (select full_name from users where id = g.leader_id) as leader_name,
        (select json_build_object('id', mt.id, 'title', mt.title, 'starts_at', mt.starts_at, 'location', mt.location)
           from work_group_meetings mt where mt.group_id = g.id and mt.status = 'planned' and mt.starts_at > now() - interval '2 hours'
           order by mt.starts_at limit 1) as next_meeting,
        (select max(created_at) from work_group_messages ms where ms.group_id = g.id) as last_message_at
      from work_group_members m
      join work_groups g on g.id = m.group_id
      join work_groupings gp on gp.id = g.grouping_id
      join courses c on c.id = gp.course_id
      where m.student_id = ${user.id} and gp.is_published
      order by gp.created_at desc`;
    return rows;
  }

  const courses = await managedCourseIds(user);
  if (courses && !courses.length) return [];
  const courseId = p.get("course_id");
  return sql`
    select gp.id, gp.title, gp.description, gp.group_size, gp.name_pattern, gp.skip, gp.is_published, gp.created_at, gp.assessment_id,
      (select count(*)::int from assessments a where a.grouping_id = gp.id) as evaluations,
      c.id as course_id, c.code as course_code, c.name as course_name, c.color as course_color,
      (select count(*)::int from work_groups g where g.grouping_id = gp.id) as groups,
      (select count(*)::int from work_group_members m where m.grouping_id = gp.id) as students,
      (select count(*)::int from work_group_meetings mt join work_groups g on g.id = mt.group_id
        where g.grouping_id = gp.id and mt.status = 'planned' and mt.starts_at > now()) as upcoming_meetings,
      (select full_name from users where id = gp.created_by) as author_name
    from work_groupings gp join courses c on c.id = gp.course_id
    where true
      ${courses ? sql`and gp.course_id in ${sql(courses)}` : sql``}
      ${courseId ? sql`and gp.course_id = ${courseId}` : sql``}
    order by gp.created_at desc`;
}, ["teacher", "student"]);

const createSchema = z.object({
  course_id: uuid,
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).optional().nullable(),
  group_size: z.number().int().min(1).max(500),
  name_pattern: z.string().trim().min(1).max(60),
  skip: z.number().int().min(0).max(50).default(0),
  order_by: z.enum(["name", "matricule", "random"]).default("name"),
  remainder: z.enum(["spread", "last"]).default("spread"),
  seed: z.number().int().min(1).max(2_147_483_647).optional(),
  is_published: z.boolean().default(true),
  /** Noms choisis dans l'aperçu (un par groupe) ; sinon le modèle de nom. */
  names: z.array(z.string().trim().max(120)).max(1000).optional(),
  /** Chef choisi dans l'aperçu (id d'étudiant par groupe) ; sinon le premier membre. */
  leaders: z.array(uuid.nullable()).max(1000).optional(),
  /** Sous-ensemble d'étudiants (sinon tous les inscrits au cours). */
  student_ids: z.array(uuid).max(5000).optional(),
});

/** Crée un groupement et répartit automatiquement les étudiants du cours. */
export const POST = route(async (req, { user }) => {
  const d = await body(req, createSchema);
  await assertCourse(user, d.course_id);

  let people = (await sql`
    select u.id, u.full_name, u.matricule from enrollments e join users u on u.id = e.student_id
    where e.course_id = ${d.course_id} and u.role = 'student' and u.is_active`) as unknown as Person[];
  if (d.student_ids?.length) {
    const keep = new Set(d.student_ids);
    people = people.filter((p) => keep.has(p.id));
  }
  if (!people.length) throw bad("Aucun étudiant inscrit à ce cours");

  const ordered = orderPeople(people, d.order_by, d.seed ?? Math.floor(Math.random() * 1e9) + 1);
  const parts = splitIntoGroups(ordered, { size: d.group_size, skip: d.skip, remainder: d.remainder });

  const result = await sql.begin(async (tx) => {
    const [gp] = await tx`
      insert into work_groupings (course_id, title, description, group_size, name_pattern, skip, order_by, remainder, is_published, created_by)
      values (${d.course_id}, ${d.title}, ${d.description ?? null}, ${d.group_size}, ${d.name_pattern}, ${d.skip}, ${d.order_by}, ${d.remainder}, ${d.is_published}, ${user.id})
      returning id`;
    const names = groupNames(d.name_pattern, parts.length);
    const groupRows = parts.map((members, i) => ({
      grouping_id: gp.id as string,
      name: (d.names?.[i]?.trim() || names[i]).slice(0, 120),
      position: i,
      // Chef obligatoire : celui choisi dans l'aperçu, sinon le premier membre
      leader_id: members.some((m) => m.id === d.leaders?.[i]) ? (d.leaders![i] as string) : members[0].id,
    }));
    const groups = await tx`insert into work_groups ${tx(groupRows, "grouping_id", "name", "position", "leader_id")} returning id, name, position`;
    const byPos = new Map<number, string>(groups.map((g) => [g.position as number, g.id as string]));
    const memberRows = parts.flatMap((members, i) =>
      members.map((p, j) => ({ group_id: byPos.get(i)!, grouping_id: gp.id as string, student_id: p.id, position: j }))
    );
    for (let i = 0; i < memberRows.length; i += 1000) {
      await tx`insert into work_group_members ${tx(memberRows.slice(i, i + 1000), "group_id", "grouping_id", "student_id", "position")}`;
    }
    return { id: gp.id as string, groups: groups.map((g) => ({ id: g.id as string, name: g.name as string, position: g.position as number })) };
  });

  await logActivity(user.id, "grouping_create", "grouping", result.id, { course_id: d.course_id, groups: parts.length });
  if (d.is_published) {
    await notifyMany(
      parts.flatMap((members, i) => {
        const g = result.groups.find((x) => x.position === i)!;
        const leader = members.some((m) => m.id === d.leaders?.[i]) ? d.leaders![i] : members[0].id;
        return members.map((p) => ({
          user_id: p.id,
          title: `Groupe de travail : ${d.title}`,
          body: `Vous êtes dans « ${g.name} »${p.id === leader ? " en tant que chef de groupe" : ""}.`,
          link: `/groups/${g.id}`,
        }));
      })
    );
  }
  await emitGroups({ grouping_id: result.id, course_id: d.course_id, user_ids: people.map((p) => p.id) });
  return { id: result.id, groups: parts.length, students: people.length };
}, ["teacher"]);
