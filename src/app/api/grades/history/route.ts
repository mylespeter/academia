import { route, bad, assertCourse } from "@/lib/api";
import { sql } from "@/lib/db";

/** Historique des dernières saisies (pour l'onglet "Historique" de la saisie). */
export const GET = route(async (req, { user }) => {
  const p = req.nextUrl.searchParams;
  const courseId = p.get("course_id");
  const assessmentId = p.get("assessment_id");
  const studentId = p.get("student_id");
  const limit = Math.min(500, Number(p.get("limit") || 60));
  if (!courseId) throw bad("course_id requis");
  await assertCourse(user, courseId);
  return sql`
    select h.id, h.assessment_id, h.student_id, h.old_score, h.new_score, h.old_absent, h.new_absent, h.action, h.source, h.changed_at,
      u.full_name as student_name, u.matricule,
      coalesce(a.title, gc.name || ' N°' || a.number) as assessment_label, a.max_score,
      cb.first_name || ' ' || cb.last_name as changed_by_name,
      g.score as current_score, g.is_absent as current_absent
    from grade_history h
    join assessments a on a.id = h.assessment_id
    join grade_categories gc on gc.id = a.category_id
    join users u on u.id = h.student_id
    left join users cb on cb.id = h.changed_by
    left join grades g on g.assessment_id = h.assessment_id and g.student_id = h.student_id
    where a.course_id = ${courseId}
      ${assessmentId ? sql`and h.assessment_id = ${assessmentId}` : sql``}
      ${studentId ? sql`and h.student_id = ${studentId}` : sql``}
    order by h.changed_at desc, h.id desc
    limit ${limit}`;
}, ["teacher"]);
