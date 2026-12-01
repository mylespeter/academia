import { z } from "zod";
import { route, body, bad, forbidden, searchParams, uuid } from "@/lib/api";
import { sql } from "@/lib/db";
import { emitGroups, fixRoles, groupAccess, notifyMany } from "@/lib/groups";

/** Ajoute ou déplace un étudiant dans ce groupe (enseignant). */
export const POST = route(async (req, { user, params }) => {
  const a = await groupAccess(user, params.id);
  if (!a.manager) throw forbidden();
  const { student_id } = await body(req, z.object({ student_id: uuid }));
  const g = a.group;
  const enrolled = await sql`select 1 from enrollments where course_id = ${g.course_id} and student_id = ${student_id}`;
  if (!enrolled.length) throw bad("Cet étudiant n'est pas inscrit au cours");

  const [prev] = await sql`select group_id from work_group_members where grouping_id = ${g.grouping_id} and student_id = ${student_id}`;
  if (prev?.group_id === g.id) return { ok: true };
  await sql.begin(async (tx) => {
    await tx`delete from work_group_members where grouping_id = ${g.grouping_id} and student_id = ${student_id}`;
    await tx`
      insert into work_group_members (group_id, grouping_id, student_id, position)
      values (${g.id}, ${g.grouping_id}, ${student_id}, (select coalesce(max(position), -1) + 1 from work_group_members where group_id = ${g.id}))`;
  });
  await fixRoles([g.id as string, prev?.group_id as string]);
  await notifyMany([{ user_id: student_id, title: `Nouveau groupe : ${g.name}`, body: `${g.grouping_title} · ${g.course_name}`, link: `/groups/${g.id}` }]);
  await emitGroups({ grouping_id: g.grouping_id, group_ids: [g.id, prev?.group_id].filter(Boolean), course_id: g.course_id });
  return { ok: true };
});

/** Retire un étudiant du groupe (il redevient « non réparti »). */
export const DELETE = route(async (req, { user, params }) => {
  const a = await groupAccess(user, params.id);
  if (!a.manager) throw forbidden();
  const sid = uuid.parse(searchParams(req).get("student_id"));
  const g = a.group;
  const left = await sql`select count(*)::int as n from work_group_members where group_id = ${g.id}`;
  if (left[0].n <= 1) throw bad("Un groupe doit garder au moins un membre (son chef). Supprimez plutôt le groupement.");
  await sql`delete from work_group_members where group_id = ${g.id} and student_id = ${sid}`;
  await fixRoles([g.id as string]);
  await emitGroups({ grouping_id: g.grouping_id, group_ids: [g.id], course_id: g.course_id, user_ids: [sid] });
  return { ok: true };
});
