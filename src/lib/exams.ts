import "server-only";
import { sql } from "./db";
import { saveGrades } from "./grades";
import { emit } from "./realtime-server";
import { normalize } from "./utils";
import { notFound } from "./api";

export type QType = "single" | "multiple" | "true_false" | "short_text" | "long_text" | "number" | "file";
export interface Question {
  id: string;
  type: QType;
  points: number;
  correct: unknown;
  options: { id: string; label: string }[];
}

export const MANUAL_TYPES: QType[] = ["long_text", "file"];

const isEmptyAnswer = (a: unknown) => a === null || a === undefined || a === "" || (Array.isArray(a) && a.length === 0);

/**
 * Correction automatique d'une réponse.
 * Retourne points = null si la question nécessite une correction manuelle.
 */
export function autoGrade(q: Question, answer: unknown, partial: boolean, hasFile = false): { points: number | null; correct: boolean | null } {
  const pts = Number(q.points) || 0;
  if (q.type === "file") return hasFile ? { points: null, correct: null } : { points: 0, correct: false };
  if (isEmptyAnswer(answer)) return { points: 0, correct: false };

  switch (q.type) {
    case "single":
    case "true_false": {
      const c = Array.isArray(q.correct) ? (q.correct as string[]) : [];
      const ok = c.includes(String(answer));
      return { points: ok ? pts : 0, correct: ok };
    }
    case "multiple": {
      const c = new Set(Array.isArray(q.correct) ? (q.correct as string[]) : []);
      const a = new Set(Array.isArray(answer) ? (answer as string[]).map(String) : []);
      const good = [...a].filter((x) => c.has(x)).length;
      const wrong = [...a].filter((x) => !c.has(x)).length;
      const exact = good === c.size && wrong === 0;
      if (exact) return { points: pts, correct: true };
      if (!partial || !c.size) return { points: 0, correct: false };
      const ratio = Math.max(0, (good - wrong) / c.size);
      return { points: Math.round(pts * ratio * 100) / 100, correct: false };
    }
    case "short_text": {
      const accepted = Array.isArray(q.correct) ? (q.correct as string[]).filter(Boolean) : [];
      if (!accepted.length) return { points: null, correct: null }; // pas de réponse de référence → manuel
      const norm = (s: unknown) => normalize(s).replace(/\s+/g, " ").replace(/[.!?;,]+$/, "");
      const ok = accepted.some((x) => norm(x) === norm(answer));
      return { points: ok ? pts : 0, correct: ok };
    }
    case "number": {
      const c = (q.correct || {}) as { value?: number; tolerance?: number };
      if (c.value === undefined || c.value === null) return { points: null, correct: null };
      const n = Number(String(answer).replace(",", "."));
      const ok = !Number.isNaN(n) && Math.abs(n - Number(c.value)) <= Number(c.tolerance || 0);
      return { points: ok ? pts : 0, correct: ok };
    }
    case "long_text":
      return { points: null, correct: null };
  }
  return { points: 0, correct: false };
}

/** Corrige toutes les réponses d'une tentative et calcule les totaux. */
export async function finalizeAttempt(attemptId: string, reason = "submit") {
  const [att] = await sql`
    select a.id, a.exam_id, a.student_id, a.status, e.partial_credit, e.course_id, e.assessment_id
    from exam_attempts a join exams e on e.id = a.exam_id where a.id = ${attemptId}`;
  if (!att) throw notFound("Tentative introuvable");
  const questions = (await sql`select id, type, points, correct, options from exam_questions where exam_id = ${att.exam_id}`) as unknown as Question[];
  const answers = await sql`select question_id, answer, file_path, manual_points from exam_answers where attempt_id = ${attemptId}`;
  const byQ = new Map(answers.map((a) => [a.question_id as string, a]));

  let auto = 0;
  let pending = false;
  let max = 0;
  const rows: Record<string, unknown>[] = [];
  for (const q of questions) {
    max += Number(q.points) || 0;
    const a = byQ.get(q.id);
    const g = autoGrade(q, a?.answer, att.partial_credit, Boolean(a?.file_path));
    if (g.points === null) {
      if (a?.manual_points == null) pending = true;
    } else auto += g.points;
    rows.push({ attempt_id: attemptId, question_id: q.id, answer: null, is_correct: g.correct, auto_points: g.points });
  }
  if (rows.length) {
    await sql`
      insert into exam_answers ${sql(rows as never[], "attempt_id", "question_id", "answer", "is_correct", "auto_points")}
      on conflict (attempt_id, question_id) do update set is_correct = excluded.is_correct, auto_points = excluded.auto_points`;
  }
  const [m] = await sql`select coalesce(sum(manual_points), 0)::float as m from exam_answers where attempt_id = ${attemptId} and auto_points is null`;
  const score = Math.round((auto + Number(m.m)) * 100) / 100;
  await sql`
    update exam_attempts set
      status = ${pending ? "pending_review" : "graded"},
      submitted_at = coalesce(submitted_at, now()),
      submit_reason = coalesce(submit_reason, ${reason}),
      auto_score = ${auto}, manual_score = ${Number(m.m)}, score = ${score}, max_score = ${max}
    where id = ${attemptId}`;
  if (!pending) await pushGrade(att.exam_id, att.student_id);
  await emit({ scope: "attempts", ids: [attemptId], course_id: att.course_id, exam_id: att.exam_id, user_ids: [att.student_id] });
  return { score, max, pending };
}

/** Recalcule après correction manuelle. */
export async function recomputeAttempt(attemptId: string) {
  const [att] = await sql`select exam_id, student_id from exam_attempts where id = ${attemptId}`;
  const rows = await sql`
    select q.points, ans.auto_points, ans.manual_points, q.type
    from exam_questions q left join exam_answers ans on ans.question_id = q.id and ans.attempt_id = ${attemptId}
    where q.exam_id = ${att.exam_id}`;
  let auto = 0;
  let manual = 0;
  let pending = false;
  let max = 0;
  for (const r of rows) {
    max += Number(r.points) || 0;
    if (r.manual_points != null) manual += Number(r.manual_points);
    else if (r.auto_points != null) auto += Number(r.auto_points);
    else pending = true;
  }
  const score = Math.round((auto + manual) * 100) / 100;
  await sql`update exam_attempts set auto_score = ${auto}, manual_score = ${manual}, score = ${score}, max_score = ${max},
            status = ${pending ? "pending_review" : "graded"} where id = ${attemptId}`;
  if (!pending) await pushGrade(att.exam_id, att.student_id);
  return { score, max, pending };
}

/** Reporte la meilleure note du test dans l'évaluation liée (convertie au maxima de l'évaluation). */
export async function pushGrade(examId: string, studentId: string) {
  const [e] = await sql`
    select e.assessment_id, e.created_by, a.max_score as a_max
    from exams e left join assessments a on a.id = e.assessment_id where e.id = ${examId}`;
  if (!e?.assessment_id) return;
  const [best] = await sql`
    select score, max_score from exam_attempts
    where exam_id = ${examId} and student_id = ${studentId} and status = 'graded' and max_score > 0
    order by (score / max_score) desc limit 1`;
  if (!best) return;
  const scaled = Math.round((Number(best.score) / Number(best.max_score)) * Number(e.a_max) * 100) / 100;
  await saveGrades(e.assessment_id, [{ student_id: studentId, score: Math.min(scaled, Number(e.a_max)) }], { by: e.created_by, source: "exam" });
}

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Fenêtre de disponibilité d'un examen pour un étudiant. */
export function availability(e: { status: string; starts_at: string | Date | null; ends_at: string | Date | null }, now = new Date()) {
  if (e.status === "draft") return "draft" as const;
  if (e.status === "closed") return "closed" as const;
  if (e.starts_at && new Date(e.starts_at) > now) return "upcoming" as const;
  if (e.ends_at && new Date(e.ends_at) < now) return "closed" as const;
  return "open" as const;
}
