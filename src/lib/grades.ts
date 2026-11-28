import "server-only";
import { getSetting, sql } from "./db";
import { emit } from "./realtime-server";
import { notify } from "./notify";
import { bad, notFound } from "./api";

export interface GradeEntry {
  student_id: string;
  score: number | null;
  is_absent?: boolean;
  comment?: string | null;
}

/**
 * Enregistre (upsert) un lot de cotes pour une évaluation.
 * - vérifie le maxima et l'inscription des étudiants
 * - score null + is_absent false ⇒ suppression de la cote
 * - historique automatique (trigger SQL)
 * - notification aux étudiants pour les nouvelles cotes publiées
 */
export async function saveGrades(
  assessmentId: string,
  entries: GradeEntry[],
  opts: { by: string; source?: "manual" | "exam" | "import"; overwrite?: boolean }
) {
  const [a] = await sql`
    select a.id, a.course_id, a.max_score, a.is_published, coalesce(a.title, gc.name || ' N°' || a.number) as label, c.name as course_name
    from assessments a join grade_categories gc on gc.id = a.category_id join courses c on c.id = a.course_id
    where a.id = ${assessmentId}`;
  if (!a) throw notFound("Évaluation introuvable");

  const ids = [...new Set(entries.map((e) => e.student_id))];
  if (!ids.length) return { saved: 0, deleted: 0, skipped: 0, label: a.label as string, course_id: a.course_id as string };
  const enrolled = new Set(
    (await sql`select student_id from enrollments where course_id = ${a.course_id} and student_id in ${sql(ids)}`).map((r) => r.student_id as string)
  );
  const existing = new Map(
    (await sql`select student_id, score, is_absent from grades where assessment_id = ${assessmentId} and student_id in ${sql(ids)}`).map((r) => [
      r.student_id as string,
      r,
    ])
  );

  const upserts: Record<string, unknown>[] = [];
  const deletes: string[] = [];
  let skipped = 0;
  for (const e of entries) {
    if (!enrolled.has(e.student_id)) throw bad("Un des étudiants n'est pas inscrit à ce cours");
    if (e.score !== null && (e.score < 0 || e.score > Number(a.max_score))) throw bad(`Cote ${e.score} hors limites (0 – ${a.max_score})`);
    if (opts.overwrite === false && existing.has(e.student_id)) {
      skipped++;
      continue;
    }
    if (e.score === null && !e.is_absent) {
      if (existing.has(e.student_id)) deletes.push(e.student_id);
      continue;
    }
    upserts.push({
      assessment_id: assessmentId,
      student_id: e.student_id,
      score: e.is_absent ? null : Math.round(Number(e.score) * 100) / 100,
      is_absent: Boolean(e.is_absent),
      comment: e.comment ?? null,
      source: opts.source ?? "manual",
      entered_by: opts.by,
    });
  }

  for (let i = 0; i < upserts.length; i += 500) {
    await sql`
      insert into grades ${sql(upserts.slice(i, i + 500), "assessment_id", "student_id", "score", "is_absent", "comment", "source", "entered_by")}
      on conflict (assessment_id, student_id) do update set
        score = excluded.score, is_absent = excluded.is_absent,
        comment = coalesce(excluded.comment, grades.comment),
        source = excluded.source, entered_by = excluded.entered_by`;
  }
  if (deletes.length) await sql`delete from grades where assessment_id = ${assessmentId} and student_id in ${sql(deletes)}`;

  const fresh = upserts.map((u) => u.student_id as string).filter((s) => !existing.has(s));
  if (a.is_published && fresh.length) {
    await notify(fresh, { title: `Nouvelle cote : ${a.label}`, body: a.course_name, link: "/student/grades", type: "grade" });
  }
  const touched = [...upserts.map((u) => u.student_id as string), ...deletes];
  await emit({ scope: "grades", course_id: a.course_id, assessment_id: assessmentId, user_ids: touched.slice(0, 300) });
  return { saved: upserts.length, deleted: deletes.length, skipped, label: a.label as string, course_id: a.course_id as string };
}

/** Échelle de la note pondérée (paramètre « school.grade_scale », 10 par défaut). */
export async function gradeScale() {
  const school = await getSetting<{ grade_scale?: number }>("school");
  const n = Number(school.grade_scale);
  return n > 0 ? n : 10;
}

/**
 * Grille complète d'un cours : étudiants × colonnes.
 * Colonnes = évaluations + tests passés sur l'app (non encore reportés dans une évaluation).
 * Une colonne de test a un id « exam:<uuid> », est en lecture seule et prend la meilleure note obtenue.
 * `include_in_sheet` indique si la colonne compte dans la fiche (totaux, export).
 */
export async function courseSheet(courseId: string, opts: { publishedOnly?: boolean } = {}) {
  const [course] = await sql`select id, code, name, academic_year, semester, promotion, credits from courses where id = ${courseId}`;
  if (!course) throw notFound("Cours introuvable");
  const assessments = await sql`
    select a.id, 'assessment' as kind, a.number, a.max_score, a.weight, a.held_on, a.is_published, a.include_in_sheet, a.category_id,
      gc.name as category_name, gc.code as category_code, gc.color as category_color, gc.sort_order,
      coalesce(a.title, gc.name || ' N°' || a.number) as label,
      gc.code || a.number as short,
      (select e.id from exams e where e.assessment_id = a.id limit 1) as exam_id
    from assessments a join grade_categories gc on gc.id = a.category_id
    where a.course_id = ${courseId} ${opts.publishedOnly ? sql`and a.is_published` : sql``}
    order by gc.sort_order, a.number`;
  const examCols = await sql`
    select 'exam:' || e.id as id, 'exam' as kind, row_number() over (order by e.created_at)::int as number,
      coalesce((select sum(q.points) from exam_questions q where q.exam_id = e.id), 0) as max_score,
      1 as weight, e.starts_at::date as held_on, true as is_published, e.include_in_sheet,
      null as category_id, 'Tests en ligne' as category_name, 'TL' as category_code, '#16a34a' as category_color, 999 as sort_order,
      e.title as label, 'TL' || row_number() over (order by e.created_at) as short, e.id as exam_id
    from exams e
    where e.course_id = ${courseId} and e.assessment_id is null and e.status <> 'draft'
    order by e.created_at`;
  const exams = examCols.filter((x) => Number(x.max_score) > 0);
  const students = await sql`
    select u.id, u.matricule, u.first_name, u.middle_name, u.last_name, u.full_name, u.email, u.promotion, u.gender
    from enrollments e join users u on u.id = e.student_id
    where e.course_id = ${courseId}
    order by u.last_name, u.middle_name, u.first_name`;
  const grades = await sql`
    select g.assessment_id, g.student_id, g.score, g.is_absent, g.source, g.updated_at
    from grades g join assessments a on a.id = g.assessment_id
    where a.course_id = ${courseId}`;
  const examGrades = exams.length
    ? await sql`
        select 'exam:' || t.exam_id as assessment_id, t.student_id, max(t.score) as score, false as is_absent, 'exam' as source, max(t.submitted_at) as updated_at
        from exam_attempts t
        where t.exam_id in ${sql(exams.map((x) => x.exam_id as string))} and t.score is not null and t.status <> 'in_progress'
        group by t.exam_id, t.student_id`
    : [];
  const teachers = await sql`
    select u.first_name || ' ' || u.last_name as name, u.title from course_teachers t join users u on u.id = t.user_id where t.course_id = ${courseId}`;
  const school = await getSetting<{ name?: string; academic_year?: string; pass_mark?: number; grade_scale?: number }>("school");
  const scale = Number(school.grade_scale) > 0 ? Number(school.grade_scale) : 10;
  return {
    course,
    assessments: [...assessments, ...exams],
    students,
    grades: [...grades, ...examGrades],
    teachers,
    scale,
    // En-tête de la fiche officielle (générée dans le navigateur)
    school: { name: school.name ?? null, academic_year: school.academic_year ?? null, pass_mark: school.pass_mark ?? 50 },
  };
}
