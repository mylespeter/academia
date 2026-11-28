import { route, body, assertCourse, managedCourseIds } from "@/lib/api";
import { sql, logActivity } from "@/lib/db";
import { emit } from "@/lib/realtime-server";
import { examSchema } from "@/lib/schemas";
import { availability } from "@/lib/exams";

export const GET = route(async (req, { user }) => {
  const courseId = req.nextUrl.searchParams.get("course_id");
  if (user.role === "student") {
    const rows = await sql`
      select e.id, e.title, e.description, e.status, e.starts_at, e.ends_at, e.duration_minutes, e.max_attempts, e.show_results,
             e.course_id, c.code as course_code, c.name as course_name, c.color as course_color,
             (select count(*)::int from exam_questions q where q.exam_id = e.id) as questions_count,
             (select coalesce(sum(points),0)::float from exam_questions q where q.exam_id = e.id) as total_points,
             coalesce((select json_agg(json_build_object('id', a.id, 'status', a.status, 'score', a.score, 'max_score', a.max_score,
                'submitted_at', a.submitted_at, 'deadline_at', a.deadline_at) order by a.attempt_no)
              from exam_attempts a where a.exam_id = e.id and a.student_id = ${user.id}), '[]') as attempts
      from exams e
      join courses c on c.id = e.course_id
      join enrollments en on en.course_id = e.course_id and en.student_id = ${user.id}
      where e.status <> 'draft'
      order by coalesce(e.starts_at, e.created_at) desc`;
    return rows.map((r) => {
      const av = availability(r);
      const showScore = r.show_results === "immediate" || (r.show_results === "after_close" && av === "closed");
      return {
        ...r,
        availability: av,
        attempts: (r.attempts as { score: number | null }[]).map((a) => (showScore ? a : { ...a, score: null })),
      };
    });
  }
  const ids = await managedCourseIds(user);
  return sql`
    select e.*, c.code as course_code, c.name as course_name, c.color as course_color,
      coalesce(asm.title, gc.name || ' N°' || asm.number) as assessment_label,
      (select count(*)::int from exam_questions q where q.exam_id = e.id) as questions_count,
      (select coalesce(sum(points),0)::float from exam_questions q where q.exam_id = e.id) as total_points,
      (select count(*)::int from exam_attempts a where a.exam_id = e.id) as attempts_count,
      (select count(*)::int from exam_attempts a where a.exam_id = e.id and a.status = 'in_progress') as live_count,
      (select count(*)::int from exam_attempts a where a.exam_id = e.id and a.status = 'pending_review') as pending_count,
      (select avg(a.score / nullif(a.max_score,0) * 100)::float from exam_attempts a where a.exam_id = e.id and a.status = 'graded') as avg_pct,
      (select count(*)::int from enrollments en where en.course_id = e.course_id) as students_count
    from exams e join courses c on c.id = e.course_id
    left join assessments asm on asm.id = e.assessment_id
    left join grade_categories gc on gc.id = asm.category_id
    where true
      ${ids ? sql`and e.course_id in ${sql(ids.length ? ids : ["00000000-0000-0000-0000-000000000000"])}` : sql``}
      ${courseId ? sql`and e.course_id = ${courseId}` : sql``}
    order by e.created_at desc`;
});

export const POST = route(async (req, { user }) => {
  const d = await body(req, examSchema);
  await assertCourse(user, d.course_id);
  const [e] = await sql`
    insert into exams ${sql({
      course_id: d.course_id,
      title: d.title,
      description: d.description ?? null,
      instructions: d.instructions ?? null,
      status: "draft",
      starts_at: d.starts_at ?? null,
      ends_at: d.ends_at ?? null,
      duration_minutes: d.duration_minutes ?? null,
      max_attempts: d.max_attempts ?? 1,
      shuffle_questions: d.shuffle_questions ?? false,
      shuffle_options: d.shuffle_options ?? false,
      partial_credit: d.partial_credit ?? false,
      show_results: d.show_results ?? "immediate",
      show_correct_answers: d.show_correct_answers ?? false,
      settings: sql.json((d.settings ?? {}) as never) as never,
      assessment_id: d.assessment_id ?? null,
      created_by: user.id,
    })}
    returning id`;
  await logActivity(user.id, "exam_create", "exam", e.id);
  await emit({ scope: "exams", ids: [e.id], course_id: d.course_id });
  return { id: e.id };
}, ["teacher"]);
