import { route } from "@/lib/api";
import { sql } from "@/lib/db";
import { resultsVisible } from "@/lib/attempts";

/**
 * Toutes les cotes de l'étudiant connecté, par cours :
 * évaluations publiées (TD, TP, interros, examens…) + tests passés sur l'app.
 * Un test déjà reporté dans une évaluation publiée n'apparaît qu'une fois (via l'évaluation).
 */
export const GET = route(async (_req, { user }) => {
  const rows = await sql`
    select c.id as course_id, c.code, c.name as course_name, c.color, c.credits, c.semester,
      a.id as assessment_id, a.number, a.max_score, a.weight, a.held_on,
      coalesce(a.title, gc.name || ' N°' || a.number) as label, gc.name as category_name, gc.code as category_code, gc.color as category_color,
      g.score, g.is_absent, g.comment, g.updated_at, g.source,
      (select avg(g2.score)::float from grades g2 where g2.assessment_id = a.id and g2.score is not null) as class_avg
    from enrollments e
    join courses c on c.id = e.course_id
    join assessments a on a.course_id = c.id and a.is_published
    join grade_categories gc on gc.id = a.category_id
    left join grades g on g.assessment_id = a.id and g.student_id = e.student_id
    where e.student_id = ${user.id}
    order by c.name, gc.sort_order, a.number`;
  // Tests passés sur l'app : meilleure tentative déposée
  const exams = await sql`
    select distinct on (x.id)
      c.id as course_id, x.id as exam_id, x.title, x.show_results, x.status as exam_status, x.starts_at, x.ends_at,
      t.id as attempt_id, t.status as attempt_status, t.score, t.max_score, t.submitted_at, t.graded_at,
      (select avg(t2.score)::float from exam_attempts t2 where t2.exam_id = x.id and t2.score is not null and t2.status = 'graded') as class_avg
    from exam_attempts t
    join exams x on x.id = t.exam_id
    join courses c on c.id = x.course_id
    left join assessments la on la.id = x.assessment_id
    where t.student_id = ${user.id} and t.status <> 'in_progress'
      and (x.assessment_id is null or not coalesce(la.is_published, false))
    order by x.id, t.score desc nulls last, t.submitted_at desc`;
  const examItems = exams.map((e) => {
    const visible = resultsVisible(e as never);
    const pending = e.attempt_status === "pending_review";
    return {
      course_id: e.course_id,
      kind: "exam" as const,
      assessment_id: `exam:${e.exam_id}`,
      exam_id: e.exam_id,
      number: 0,
      label: e.title,
      category_name: "Test en ligne",
      category_code: "TL",
      category_color: "#16a34a",
      max_score: e.max_score,
      weight: 1,
      held_on: e.submitted_at,
      score: visible && !pending ? e.score : null,
      is_absent: false,
      comment: null,
      updated_at: e.graded_at || e.submitted_at,
      source: "exam",
      class_avg: visible ? e.class_avg : null,
      /** Statut affiché à l'étudiant quand la note n'est pas visible. */
      state: pending ? "pending_review" : visible ? "graded" : "hidden",
    };
  });

  const courses = new Map<string, { id: string; code: string; name: string; color: string; credits: number | null; semester: string | null; items: typeof rows }>();
  for (const r of rows) {
    if (!courses.has(r.course_id))
      courses.set(r.course_id, { id: r.course_id, code: r.code, name: r.course_name, color: r.color, credits: r.credits, semester: r.semester, items: [] as never });
    courses.get(r.course_id)!.items.push({ ...r, kind: "assessment", state: r.score != null || r.is_absent ? "graded" : "none" });
  }
  const enrolled = await sql`select c.id, c.code, c.name, c.color from enrollments e join courses c on c.id = e.course_id where e.student_id = ${user.id} order by c.name`;
  for (const c of enrolled) if (!courses.has(c.id)) courses.set(c.id, { ...c, credits: null, semester: null, items: [] as never } as never);
  for (const it of examItems) courses.get(it.course_id)?.items.push(it as never);
  return [...courses.values()];
});
