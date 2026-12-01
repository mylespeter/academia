import { route, managedCourseIds } from "@/lib/api";
import { sql } from "@/lib/db";
import { formWindow, isAudience } from "@/lib/forms";
import { availability } from "@/lib/exams";

const NIL = "00000000-0000-0000-0000-000000000000";

/**
 * Exécute les requêtes par petits groupes (3 à la fois) : plus rapide qu'une à une, mais sans ouvrir
 * une dizaine de connexions d'un coup vers le pooler (ce qui bloque quand la liaison est lente).
 * Les requêtes postgres.js ne partent qu'au moment où on les attend.
 */
async function waves<const T extends readonly unknown[]>(items: T, size = 3): Promise<{ -readonly [K in keyof T]: Awaited<T[K]> }> {
  const out: unknown[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size))));
  return out as never;
}

export const GET = route(async (req, { user }) => {
  // ?view=student : l'admin peut ouvrir l'espace étudiant sans recevoir les données admin
  if (user.role === "student" || req.nextUrl.searchParams.get("view") === "student") {
    // Toutes les lectures en parallèle
    const [grades, exams, forms, [docs], [courses]] = await Promise.all([
      sql`
      select g.score, a.max_score, g.updated_at, g.is_absent, c.name as course_name, c.code,
             coalesce(a.title, gc.name || ' N°' || a.number) as label
      from grades g join assessments a on a.id = g.assessment_id and a.is_published
      join grade_categories gc on gc.id = a.category_id
      join courses c on c.id = a.course_id
      where g.student_id = ${user.id} order by g.updated_at desc`,
      sql`
      select e.id, e.title, e.status, e.starts_at, e.ends_at, e.duration_minutes, e.max_attempts, c.code, c.name as course_name,
             (select count(*)::int from exam_attempts a where a.exam_id = e.id and a.student_id = ${user.id}) as attempts,
             (select count(*)::int from exam_attempts a where a.exam_id = e.id and a.student_id = ${user.id} and a.status = 'in_progress') as in_progress
      from exams e join courses c on c.id = e.course_id
      join enrollments en on en.course_id = e.course_id and en.student_id = ${user.id}
      where e.status = 'published'`,
      sql`
      select f.id, f.title, f.status, f.opens_at, f.closes_at, f.audience, f.course_id, f.allow_multiple, c.name as course_name,
             (select count(*)::int from form_responses r where r.form_id = f.id and r.user_id = ${user.id}) as answered
      from forms f left join courses c on c.id = f.course_id where f.status = 'published'`,
      sql`
      select count(*)::int as n from documents d
      where d.created_at > now() - interval '14 days' and d.exam_id is null and (d.visibility = 'public' or (d.visibility = 'course' and d.course_id in (select course_id from enrollments where student_id = ${user.id})))`,
      sql`select count(*)::int as n from enrollments where student_id = ${user.id}`,
    ]);
    const scored = grades.filter((g) => g.score !== null);
    const avg = scored.length ? scored.reduce((s, g) => s + (Number(g.score) / Number(g.max_score)) * 100, 0) / scored.length : null;
    const examList = exams
      .map((e) => ({ ...e, availability: availability(e) }))
      .filter((e) => e.availability === "open" || e.availability === "upcoming");
    const open = forms.filter((f) => formWindow(f) === "open");
    const allowed = await Promise.all(open.map((f) => isAudience(user, f)));
    const formList = open.filter((_, i) => allowed[i]);
    return {
      role: "student",
      average_pct: avg,
      grades_count: scored.length,
      new_grades: grades.filter((g) => Date.now() - new Date(g.updated_at).getTime() < 7 * 864e5).length,
      recent_grades: grades.slice(0, 6),
      exams: examList,
      exams_open: examList.filter((e) => e.availability === "open" && e.attempts < e.max_attempts).length,
      forms: formList,
      forms_todo: formList.filter((f) => !f.answered).length,
      new_documents: docs.n,
      courses: courses.n,
    };
  }

  const ids = await managedCourseIds(user);
  const list = ids ? (ids.length ? ids : [NIL]) : null;
  const courseFilter = (col: string) => (list ? sql`and ${sql(col)} in ${sql(list)}` : sql``);

  const [[counts], dist, [pass], activity, perCourse, recent, upcoming, pending, log] = await waves([
    sql`
    select
      (select count(*)::int from users where role = 'student' and is_active) as students,
      (select count(*)::int from users where role = 'teacher' and is_active) as teachers,
      (select count(*)::int from courses c where c.is_active ${courseFilter("c.id")}) as courses,
      (select count(*)::int from exams e where e.status = 'published' ${courseFilter("e.course_id")}) as exams_published,
      (select count(*)::int from exam_attempts a join exams e on e.id = a.exam_id where a.status = 'in_progress' ${courseFilter("e.course_id")}) as attempts_live,
      (select count(*)::int from exam_attempts a join exams e on e.id = a.exam_id where a.status = 'pending_review' ${courseFilter("e.course_id")}) as pending_reviews,
      (select count(*)::int from forms f where f.status = 'published' and (f.closes_at is null or f.closes_at > now())) as forms_open,
      (select count(distinct e.student_id)::int from enrollments e where true ${courseFilter("e.course_id")}) as my_students`,
    sql`
    select width_bucket(least(g.score / a.max_score * 100, 99.999), 0, 100, 10) as b, count(*)::int as n
    from grades g join assessments a on a.id = g.assessment_id
    where g.score is not null ${courseFilter("a.course_id")}
    group by b order by b`,
    sql`
    select avg(g.score / a.max_score * 100)::float as avg_pct,
           (count(*) filter (where g.score / a.max_score >= 0.5))::float / nullif(count(*), 0) * 100 as pass_rate
    from grades g join assessments a on a.id = g.assessment_id
    where g.score is not null ${courseFilter("a.course_id")}`,
    sql`
    select to_char(d::date, 'YYYY-MM-DD') as day,
      (select count(*)::int from grade_history h join assessments a on a.id = h.assessment_id
        where h.changed_at::date = d::date ${courseFilter("a.course_id")}) as grades,
      (select count(*)::int from exam_attempts x join exams e on e.id = x.exam_id
        where x.submitted_at::date = d::date ${courseFilter("e.course_id")}) as submissions
    from generate_series(current_date - interval '13 days', current_date, interval '1 day') d`,
    sql`
    select c.id, c.code, c.name, c.color,
      (select count(*)::int from enrollments e where e.course_id = c.id) as students,
      (select avg(g.score / a.max_score * 100)::float from grades g join assessments a on a.id = g.assessment_id where a.course_id = c.id and g.score is not null) as avg_pct,
      (select count(*)::int from assessments a where a.course_id = c.id) as assessments,
      (select count(*)::int from grades g join assessments a on a.id = g.assessment_id where a.course_id = c.id) as grades_count
    from courses c where c.is_active ${courseFilter("c.id")}
    order by c.name limit 12`,
    sql`
    select h.changed_at, h.new_score, h.old_score, h.new_absent, h.action, u.full_name as student_name, a.max_score,
           coalesce(a.title, gc.name || ' N°' || a.number) as label, c.code
    from grade_history h join assessments a on a.id = h.assessment_id join grade_categories gc on gc.id = a.category_id
    join courses c on c.id = a.course_id join users u on u.id = h.student_id
    where true ${courseFilter("a.course_id")}
    order by h.changed_at desc limit 8`,
    sql`
    select e.id, e.title, e.starts_at, e.ends_at, e.type, e.color, c.code
    from events e left join courses c on c.id = e.course_id
    where e.starts_at > now() and (e.audience in ('all','staff') ${list ? sql`or e.course_id in ${sql(list)}` : sql`or true`})
    order by e.starts_at limit 5`,
    sql`
    select a.id, a.submitted_at, u.full_name, x.title, x.id as exam_id
    from exam_attempts a join exams x on x.id = a.exam_id join users u on u.id = a.student_id
    where a.status = 'pending_review' ${courseFilter("x.course_id")}
    order by a.submitted_at limit 6`,
    user.role === "admin"
      ? sql`select l.action, l.entity, l.created_at, u.full_name from activity_log l left join users u on u.id = l.actor_id order by l.created_at desc limit 8`
      : Promise.resolve([]),
  ]);
  const buckets = Array.from({ length: 10 }, (_, i) => ({ label: `${i * 10}-${i * 10 + 10}`, value: dist.find((d) => Number(d.b) === i + 1)?.n ?? 0 }));

  return {
    role: user.role,
    counts,
    distribution: buckets,
    avg_pct: pass?.avg_pct ?? null,
    pass_rate: pass?.pass_rate ?? null,
    activity,
    courses: perCourse,
    recent,
    upcoming,
    pending,
    log,
  };
});
