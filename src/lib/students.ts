import "server-only";
import { sql } from "./db";
import { forbidden, managedCourseIds, notFound } from "./api";
import { publicUrl } from "./storage";
import type { SessionUser } from "./auth";

/**
 * Accès aux fiches étudiants.
 * - admin : tous les étudiants, tous les cours ;
 * - enseignant : uniquement les étudiants inscrits à ses cours, et uniquement les données de ses cours.
 */
export async function studentScope(user: SessionUser) {
  const ids = await managedCourseIds(user);
  return { all: ids === null, courseIds: ids ?? [] };
}

/** Condition SQL : l'étudiant `u.id` est visible par l'utilisateur. */
export function visibleStudentClause(scope: { all: boolean; courseIds: string[] }) {
  if (scope.all) return sql``;
  if (!scope.courseIds.length) return sql`and false`;
  return sql`and exists (select 1 from enrollments en where en.student_id = u.id and en.course_id in ${sql(scope.courseIds)})`;
}

export async function searchStudents(user: SessionUser, q: string, limit = 8) {
  const scope = await studentScope(user);
  const term = q.trim().replace(/[%_\\]/g, "");
  if (term.length < 1) return [];
  const like = `%${term}%`;
  const starts = `${term}%`;
  const rows = await sql`
    select u.id, u.full_name, u.first_name, u.last_name, u.matricule, u.username, u.email, u.promotion, u.avatar_path, u.last_seen_at
    from users u
    where u.role = 'student'
      and (u.full_name ilike ${like} or u.matricule ilike ${like} or u.username ilike ${like} or u.email ilike ${like}
           or (u.first_name || ' ' || u.last_name) ilike ${like})
      ${visibleStudentClause(scope)}
    order by (u.matricule ilike ${starts} or u.username ilike ${starts} or u.last_name ilike ${starts} or u.first_name ilike ${starts}) desc, u.full_name
    limit ${limit}`;
  return rows.map((r) => ({ ...r, avatar_url: publicUrl(r.avatar_path as string | null) }));
}

export async function listStudents(user: SessionUser, courseId?: string | null) {
  const scope = await studentScope(user);
  if (courseId && !scope.all && !scope.courseIds.includes(courseId)) throw forbidden("Vous ne gérez pas ce cours");
  const courses = courseId ? [courseId] : scope.all ? null : scope.courseIds;
  if (courses && !courses.length) return [];
  const rows = await sql`
    select u.id, u.full_name, u.first_name, u.middle_name, u.last_name, u.matricule, u.username, u.email, u.phone, u.promotion, u.gender,
      u.avatar_path, u.is_active, u.last_seen_at, u.last_login_at, u.created_at,
      coalesce((
        select json_agg(json_build_object('id', c.id, 'code', c.code, 'name', c.name, 'color', c.color) order by c.code)
        from enrollments en join courses c on c.id = en.course_id
        where en.student_id = u.id ${courses ? sql`and en.course_id in ${sql(courses)}` : sql``}
      ), '[]'::json) as courses,
      (
        select round(avg(g.score / a.max_score) * 100, 1)
        from grades g join assessments a on a.id = g.assessment_id
        where g.student_id = u.id and g.score is not null ${courses ? sql`and a.course_id in ${sql(courses)}` : sql``}
      ) as avg_pct,
      (
        select count(*)::int from grades g join assessments a on a.id = g.assessment_id
        where g.student_id = u.id ${courses ? sql`and a.course_id in ${sql(courses)}` : sql``}
      ) as grades_count,
      (
        select count(*)::int from grades g join assessments a on a.id = g.assessment_id
        where g.student_id = u.id and g.is_absent ${courses ? sql`and a.course_id in ${sql(courses)}` : sql``}
      ) as absences,
      (
        select count(*)::int from exam_attempts t join exams e on e.id = t.exam_id
        where t.student_id = u.id and t.status <> 'in_progress' ${courses ? sql`and e.course_id in ${sql(courses)}` : sql``}
      ) as tests_count
    from users u
    where u.role = 'student'
      ${courses ? sql`and exists (select 1 from enrollments en where en.student_id = u.id and en.course_id in ${sql(courses)})` : sql``}
    order by u.last_name, u.middle_name, u.first_name`;
  return rows.map((r) => ({ ...r, avatar_url: publicUrl(r.avatar_path as string | null) }));
}

/** Fiche complète d'un étudiant, limitée aux cours visibles par l'utilisateur. */
export async function studentProfile(user: SessionUser, id: string) {
  const scope = await studentScope(user);
  const [u] = await sql`
    select u.id, u.full_name, u.first_name, u.middle_name, u.last_name, u.matricule, u.username, u.email, u.phone, u.promotion,
      u.department, u.gender, u.birth_date, u.address, u.bio, u.avatar_path, u.is_active, u.must_change_password,
      u.last_seen_at, u.last_login_at, u.created_at
    from users u where u.id = ${id} and u.role = 'student' ${visibleStudentClause(scope)}`;
  if (!u) throw notFound("Étudiant introuvable ou hors de vos cours");

  const courseFilter = scope.all ? sql`` : sql`and c.id in ${sql(scope.courseIds)}`;
  const courses = await sql`
    select c.id, c.code, c.name, c.color, c.academic_year, c.semester, c.promotion, en.created_at as enrolled_at,
      coalesce((select string_agg(t.first_name || ' ' || t.last_name, ', ') from course_teachers ct join users t on t.id = ct.user_id where ct.course_id = c.id), '') as teachers
    from enrollments en join courses c on c.id = en.course_id
    where en.student_id = ${id} ${courseFilter}
    order by c.code`;
  const cids = courses.map((c) => c.id as string);

  // Toutes les lectures en parallèle
  const [assessments, attempts, history, forms, activity, cw] = await Promise.all([
    cids.length
      ? sql`
          select a.id, a.course_id, a.category_id, a.number, a.max_score, a.weight, a.held_on, a.is_published,
            coalesce(a.title, gc.name || ' N°' || a.number) as label, gc.code || a.number as short, gc.name as category_name, gc.color as category_color,
            g.score, g.is_absent, g.source, g.updated_at, g.comment
          from assessments a join grade_categories gc on gc.id = a.category_id
          left join grades g on g.assessment_id = a.id and g.student_id = ${id}
          where a.course_id in ${sql(cids)}
          order by gc.sort_order, a.number`
      : [],
    cids.length
      ? sql`
          select t.id, t.exam_id, e.title, e.course_id, c.code as course_code, t.attempt_no, t.status, t.score, t.max_score,
            t.started_at, t.submitted_at, t.submit_reason, t.violations
          from exam_attempts t join exams e on e.id = t.exam_id join courses c on c.id = e.course_id
          where t.student_id = ${id} and e.course_id in ${sql(cids)}
          order by t.started_at desc limit 200`
      : [],
    cids.length
      ? sql`
          select h.id, h.assessment_id, h.old_score, h.new_score, h.old_absent, h.new_absent, h.action, h.source, h.changed_at,
            coalesce(a.title, gc.name || ' N°' || a.number) as label, a.max_score, c.code as course_code,
            coalesce(cb.first_name || ' ' || cb.last_name, '—') as changed_by_name
          from grade_history h
          join assessments a on a.id = h.assessment_id
          join grade_categories gc on gc.id = a.category_id
          join courses c on c.id = a.course_id
          left join users cb on cb.id = h.changed_by
          where h.student_id = ${id} and a.course_id in ${sql(cids)}
          order by h.changed_at desc limit 150`
      : [],
    scope.all
      ? sql`
          select f.id, f.title, r.submitted_at
          from form_responses r join forms f on f.id = r.form_id
          where r.user_id = ${id} order by r.submitted_at desc limit 50`.catch(() => [])
      : [],
    scope.all
      ? sql`select id, action, entity, entity_id, meta, created_at from activity_log where actor_id = ${id} order by created_at desc limit 50`
      : [],
    cids.length ? sql`select course_id, category_key, percent::float as percent from course_weights where course_id in ${sql(cids)}` : [],
  ]);

  // Synthèse par cours
  const byCourse = courses.map((c) => {
    const list = assessments.filter((a) => a.course_id === c.id);
    let total = 0;
    let max = 0;
    let wSum = 0;
    let wTot = 0;
    for (const a of list) {
      if (a.score != null) {
        total += Number(a.score);
        max += Number(a.max_score);
        wSum += (Number(a.score) / Number(a.max_score)) * Number(a.weight);
        wTot += Number(a.weight);
      }
    }
    // Pondération par type : chaque type compte pour son pourcentage (sur les cotes déjà saisies)
    const w = cw.filter((x) => x.course_id === c.id);
    let weightedPct = wTot ? (wSum / wTot) * 100 : null;
    if (w.length) {
      let pts = 0;
      let used = 0;
      for (const x of w) {
        const items = list.filter((a) => a.category_id === x.category_key && a.score != null);
        const mx = items.reduce((t, a) => t + Number(a.max_score), 0);
        if (!mx) continue;
        pts += (items.reduce((t, a) => t + Number(a.score), 0) / mx) * Number(x.percent);
        used += Number(x.percent);
      }
      weightedPct = used ? (pts / used) * 100 : null;
    }
    return {
      ...c,
      assessments: list,
      attempts: attempts.filter((t) => t.course_id === c.id),
      total,
      max,
      pct: max ? Math.round((total / max) * 1000) / 10 : null,
      weighted_pct: weightedPct != null ? Math.round(weightedPct * 10) / 10 : null,
      missing: list.filter((a) => a.score == null && !a.is_absent).length,
      absences: list.filter((a) => a.is_absent).length,
    };
  });

  return {
    student: { ...u, avatar_url: publicUrl(u.avatar_path as string | null) },
    scope: scope.all ? "all" : "teacher",
    courses: byCourse,
    attempts,
    history,
    forms,
    activity,
  };
}
