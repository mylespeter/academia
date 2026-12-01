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

/* ───────────── Plusieurs cotations par évaluation ───────────── */

export interface Criterion {
  id: string;
  label: string;
  max_score: number;
  position: number;
}

export async function criteriaOf(assessmentId: string) {
  return (await sql`select id, label, max_score, position from assessment_criteria where assessment_id = ${assessmentId} order by position, created_at`) as unknown as Criterion[];
}

/** Recalcule la cote totale (somme des cotations) des étudiants donnés. */
async function partTotals(assessmentId: string, ids: string[]) {
  const rows = ids.length
    ? await sql`select student_id, sum(score)::float as total from grade_parts where assessment_id = ${assessmentId} and student_id in ${sql(ids)} group by student_id`
    : [];
  return new Map<string, number>(rows.map((r) => [r.student_id as string, Number(r.total)] as [string, number]));
}

/**
 * Enregistre une cotation (ex. « Rapport /10 ») pour un lot d'étudiants, puis met à jour la cote
 * de l'évaluation (somme des cotations) avec saveGrades : historique, notifications et temps réel inclus.
 * « Absent » s'applique à toute l'évaluation.
 */
export async function saveParts(assessmentId: string, criterionId: string, entries: GradeEntry[], opts: { by: string }) {
  const [c] = await sql`select id, label, max_score from assessment_criteria where id = ${criterionId} and assessment_id = ${assessmentId}`;
  if (!c) throw notFound("Cotation introuvable");
  const [a] = await sql`select course_id from assessments where id = ${assessmentId}`;
  const ids = [...new Set(entries.map((e) => e.student_id))];
  if (!ids.length) return { saved: 0, deleted: 0, skipped: 0 };
  const enrolled = new Set((await sql`select student_id from enrollments where course_id = ${a.course_id} and student_id in ${sql(ids)}`).map((r) => r.student_id as string));
  const absent: string[] = [];
  const upserts: Record<string, unknown>[] = [];
  const clears: string[] = [];
  for (const e of entries) {
    if (!enrolled.has(e.student_id)) throw bad("Un des étudiants n'est pas inscrit à ce cours");
    if (e.is_absent) absent.push(e.student_id);
    else if (e.score === null) clears.push(e.student_id);
    else {
      if (e.score < 0 || e.score > Number(c.max_score)) throw bad(`${c.label} : la cote doit être entre 0 et ${c.max_score}`);
      upserts.push({ criterion_id: criterionId, assessment_id: assessmentId, student_id: e.student_id, score: Math.round(e.score * 100) / 100, entered_by: opts.by });
    }
  }
  if (upserts.length) {
    await sql`
      insert into grade_parts ${sql(upserts, "criterion_id", "assessment_id", "student_id", "score", "entered_by")}
      on conflict (criterion_id, student_id) do update set score = excluded.score, entered_by = excluded.entered_by, updated_at = now()`;
  }
  if (clears.length) await sql`delete from grade_parts where criterion_id = ${criterionId} and student_id in ${sql(clears)}`;

  const totals = await partTotals(assessmentId, ids);
  return saveGrades(
    assessmentId,
    ids.map((sid) => (absent.includes(sid) ? { student_id: sid, score: null, is_absent: true } : { student_id: sid, score: totals.has(sid) ? totals.get(sid)! : null, is_absent: false })),
    opts
  );
}

/**
 * Remplace les cotations d'une évaluation. 0 ou 1 cotation = une seule cote (par défaut).
 * Le maxima de l'évaluation devient la somme des maxima ; les totaux sont recalculés.
 */
export async function setCriteria(assessmentId: string, list: { id?: string | null; label: string; max_score: number }[], by: string) {
  const multi = list.length >= 2;
  const before = await criteriaOf(assessmentId);
  const keep = multi ? list.filter((x) => x.id && before.some((b) => b.id === x.id)) : [];
  const removed = before.filter((b) => !keep.some((k) => k.id === b.id));
  // Un maxima ne peut pas descendre sous une cote déjà saisie
  for (const k of keep) {
    const [over] = await sql`select count(*)::int as c from grade_parts where criterion_id = ${k.id!} and score > ${k.max_score}`;
    if (over.c) throw bad(`${k.label} : ${over.c} cote(s) dépassent le nouveau maxima /${k.max_score}`);
  }
  // Étudiants dont la cote dépend d'une cotation supprimée (à recalculer)
  const affected = removed.length
    ? (await sql`select distinct student_id from grade_parts where criterion_id in ${sql(removed.map((r) => r.id))}`).map((r) => r.student_id as string)
    : [];
  if (removed.length) await sql`delete from assessment_criteria where id in ${sql(removed.map((r) => r.id))}`;
  if (!multi) return []; // retour à une seule cote : les cotes déjà calculées restent telles quelles
  for (let i = 0; i < list.length; i++) {
    const x = list[i];
    if (x.id && keep.some((k) => k.id === x.id)) {
      await sql`update assessment_criteria set label = ${x.label}, max_score = ${x.max_score}, position = ${i} where id = ${x.id}`;
    } else {
      await sql`insert into assessment_criteria (assessment_id, label, max_score, position) values (${assessmentId}, ${x.label}, ${x.max_score}, ${i})`;
    }
  }
  const total = Math.round(list.reduce((s, x) => s + x.max_score, 0) * 100) / 100;
  const [over] = await sql`select count(*)::int as c from grades where assessment_id = ${assessmentId} and score > ${total}`;
  if (over.c && !affected.length) throw bad(`${over.c} cote(s) dépassent le nouveau maxima /${total}`);
  await sql`update assessments set max_score = greatest(${total}, (select coalesce(max(score), 0) from grades where assessment_id = ${assessmentId})) where id = ${assessmentId}`;
  await recomputeTotals(assessmentId, by, affected);
  await sql`update assessments set max_score = ${total} where id = ${assessmentId}`;
  return criteriaOf(assessmentId);
}

/** Recalcule la cote (somme des cotations restantes) des étudiants touchés par une cotation supprimée. */
async function recomputeTotals(assessmentId: string, by: string, affected: string[]) {
  if (!affected.length) return;
  const absent = new Set((await sql`select student_id from grades where assessment_id = ${assessmentId} and is_absent and student_id in ${sql(affected)}`).map((r) => r.student_id as string));
  const totals = await partTotals(assessmentId, affected);
  const entries = affected.filter((id) => !absent.has(id)).map((id) => ({ student_id: id, score: totals.has(id) ? totals.get(id)! : null, is_absent: false }));
  for (let i = 0; i < entries.length; i += 1000) await saveGrades(assessmentId, entries.slice(i, i + 1000), { by });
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
  // Toutes les lectures partent en même temps (au lieu de 12 allers-retours l'un après l'autre)
  const [[course], assessments, examCols, students, grades, examGradesAll, teachers, criteriaAll, partsAll, weights, school] = await Promise.all([
    sql`select id, code, name, academic_year, semester, promotion, credits from courses where id = ${courseId}`,
    sql`
      select a.id, 'assessment' as kind, a.number, a.max_score, a.weight, a.held_on, a.is_published, a.include_in_sheet, a.category_id,
        gc.name as category_name, gc.code as category_code, gc.color as category_color, gc.sort_order,
        coalesce(a.title, gc.name || ' N°' || a.number) as label,
        gc.code || a.number as short,
        (select e.id from exams e where e.assessment_id = a.id limit 1) as exam_id,
        (select count(*)::int from assessment_criteria c where c.assessment_id = a.id) as criteria_count,
        a.grouping_id, (select w.title from work_groupings w where w.id = a.grouping_id) as grouping_title
      from assessments a join grade_categories gc on gc.id = a.category_id
      where a.course_id = ${courseId} ${opts.publishedOnly ? sql`and a.is_published` : sql``}
      order by (a.grouping_id is not null), gc.sort_order, a.number`,
    sql`
      select 'exam:' || e.id as id, 'exam' as kind, row_number() over (order by e.created_at)::int as number,
        coalesce((select sum(q.points) from exam_questions q where q.exam_id = e.id), 0) as max_score,
        1 as weight, e.starts_at::date as held_on, true as is_published, e.include_in_sheet,
        null as category_id, 'Tests en ligne' as category_name, 'TL' as category_code, '#16a34a' as category_color, 999 as sort_order,
        e.title as label, 'TL' || row_number() over (order by e.created_at) as short, e.id as exam_id, 0 as criteria_count, null as grouping_id, null as grouping_title
      from exams e
      where e.course_id = ${courseId} and e.assessment_id is null and e.status <> 'draft'
      order by e.created_at`,
    sql`
      select u.id, u.matricule, u.first_name, u.middle_name, u.last_name, u.full_name, u.email, u.promotion, u.gender
      from enrollments e join users u on u.id = e.student_id
      where e.course_id = ${courseId}
      order by u.last_name, u.middle_name, u.first_name`,
    sql`
      select g.assessment_id, g.student_id, g.score, g.is_absent, g.source, g.updated_at
      from grades g join assessments a on a.id = g.assessment_id
      where a.course_id = ${courseId}`,
    sql`
      select 'exam:' || t.exam_id as assessment_id, t.student_id, max(t.score) as score, false as is_absent, 'exam' as source, max(t.submitted_at) as updated_at
      from exam_attempts t join exams e on e.id = t.exam_id
      where e.course_id = ${courseId} and e.assessment_id is null and e.status <> 'draft' and t.score is not null and t.status <> 'in_progress'
      group by t.exam_id, t.student_id`,
    sql`
      select u.first_name || ' ' || u.last_name as name, u.title from course_teachers t join users u on u.id = t.user_id where t.course_id = ${courseId}`,
    sql`
      select c.id, c.assessment_id, c.label, c.max_score, c.position
      from assessment_criteria c join assessments a on a.id = c.assessment_id
      where a.course_id = ${courseId} order by c.position, c.created_at`,
    sql`
      select p.criterion_id, p.assessment_id, p.student_id, p.score
      from grade_parts p join assessments a on a.id = p.assessment_id where a.course_id = ${courseId}`,
    sql`select category_key, percent::float as percent from course_weights where course_id = ${courseId}`,
    getSetting<{ name?: string; academic_year?: string; pass_mark?: number; grade_scale?: number }>("school"),
  ]);
  if (!course) throw notFound("Cours introuvable");
  const exams = examCols.filter((x) => Number(x.max_score) > 0);
  const examIds = new Set(exams.map((x) => x.id as string));
  const examGrades = examGradesAll.filter((g) => examIds.has(g.assessment_id as string));
  // Cases de cote (évaluations à plusieurs cotations / de groupe) : affichées séparément
  const multi = new Set(assessments.filter((a) => Number(a.criteria_count) >= 2).map((a) => a.id as string));
  const criteria = criteriaAll.filter((c) => multi.has(c.assessment_id as string));
  const parts = partsAll.filter((p) => multi.has(p.assessment_id as string));
  const scale = Number(school.grade_scale) > 0 ? Number(school.grade_scale) : 10;
  return {
    course,
    assessments: [...assessments, ...exams],
    students,
    grades: [...grades, ...examGrades],
    criteria,
    parts,
    weights,
    teachers,
    scale,
    // En-tête de la fiche officielle (générée dans le navigateur)
    school: { name: school.name ?? null, academic_year: school.academic_year ?? null, pass_mark: school.pass_mark ?? 50 },
  };
}
