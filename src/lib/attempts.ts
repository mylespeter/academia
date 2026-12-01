import "server-only";
import { sql } from "./db";
import { forbidden, notFound, HttpError } from "./api";
import type { SessionUser } from "./auth";
import { canManageCourse } from "./api";
import { availability, finalizeAttempt } from "./exams";

/** Délai de tolérance après l'heure limite (coupures réseau, envoi des dernières réponses). */
export const GRACE_MS = 90_000;

export async function loadAttempt(id: string, user: SessionUser) {
  const [a] = await sql`
    select a.*, e.course_id, e.title, e.instructions, e.settings, e.show_results, e.show_correct_answers, e.shuffle_options,
           e.status as exam_status, e.starts_at, e.ends_at, e.duration_minutes, e.partial_credit
    from exam_attempts a join exams e on e.id = a.exam_id where a.id = ${id}`;
  if (!a) throw notFound("Tentative introuvable");
  const isOwner = a.student_id === user.id;
  const isStaff = !isOwner && (await canManageCourse(user, a.course_id));
  if (!isOwner && !isStaff) throw forbidden();
  return { a, isOwner, isStaff };
}

/** Clôture automatique si le temps est écoulé. Retourne true si la tentative est (désormais) close. */
export async function enforceDeadline(a: { id: string; status: string; deadline_at: string | Date | null }) {
  if (a.status !== "in_progress") return true;
  if (a.deadline_at && Date.now() > new Date(a.deadline_at).getTime() + GRACE_MS) {
    await finalizeAttempt(a.id, "timeout");
    return true;
  }
  return false;
}

export async function assertWritable(id: string, user: SessionUser) {
  const { a, isOwner } = await loadAttempt(id, user);
  if (!isOwner) throw forbidden();
  if (await enforceDeadline(a)) throw new HttpError(409, "Le temps est écoulé : votre copie a été déposée automatiquement.");
  return a;
}

export function resultsVisible(a: { show_results: string; exam_status: string; starts_at: unknown; ends_at: unknown }) {
  if (a.show_results === "immediate") return true;
  if (a.show_results === "after_close") return availability({ status: a.exam_status, starts_at: a.starts_at as Date, ends_at: a.ends_at as Date }) === "closed";
  return false;
}

/** Mélange déterministe (même ordre à chaque rechargement pour une tentative donnée). */
export function seededShuffle<T>(arr: T[], seed: string): T[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const rnd = () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ───────── Test « d'abord dans le navigateur » ───────── */

export const VIOLATION_TYPES = new Set(["copy", "cut", "paste", "context_menu", "tab_switch", "blur", "resize", "fullscreen_exit", "shortcut", "camera_denied", "camera_lost", "devtools", "print"]);
export const EVENT_TYPES = new Set([...VIOLATION_TYPES, "snapshot", "fullscreen_enter", "start", "resume", "camera_on", "focus"]);

export type AnswerIn = { question_id: string; answer: unknown };
export type EventIn = { type: string; detail?: unknown; at?: number };

/** Enregistre un lot de réponses en une seule requête (questions inconnues ignorées). */
export async function saveAnswers(attemptId: string, examId: string, answers: AnswerIn[]) {
  if (!answers.length) return;
  const rows = answers.map((x) => ({ question_id: x.question_id, answer: x.answer ?? null }));
  await sql`
    insert into exam_answers (attempt_id, question_id, answer, updated_at)
    select ${attemptId}, x.question_id, case when jsonb_typeof(x.answer) = 'null' then null else x.answer end, now()
    from jsonb_to_recordset(${sql.json(rows as never)}) as x(question_id uuid, answer jsonb)
    where x.question_id in (select id from exam_questions where exam_id = ${examId})
    on conflict (attempt_id, question_id) do update set answer = excluded.answer, updated_at = now()`;
}

/** Enregistre un lot d'événements de surveillance ; retourne le nombre d'infractions ajoutées. */
export async function saveEvents(attemptId: string, events: EventIn[]) {
  const now = Date.now();
  const rows = events
    .filter((e) => EVENT_TYPES.has(e.type))
    .slice(0, 500)
    .map((e) => ({
      attempt_id: attemptId,
      type: e.type,
      detail: e.detail ?? null,
      // Heure réelle de l'événement (bornée : jamais dans le futur, au plus 6 h en arrière)
      created_at: new Date(Math.min(now, Math.max(now - 6 * 3600_000, Number(e.at) || now))).toISOString(),
    }));
  if (!rows.length) return 0;
  await sql`
    insert into attempt_events (attempt_id, type, detail, created_at)
    select x.attempt_id, x.type, x.detail, x.created_at
    from jsonb_to_recordset(${sql.json(rows as never)}) as x(attempt_id uuid, type text, detail jsonb, created_at timestamptz)`;
  const added = rows.filter((r) => VIOLATION_TYPES.has(r.type)).length;
  if (added) await sql`update exam_attempts set violations = violations + ${added} where id = ${attemptId}`;
  return added;
}

/** Retard d'une copie (en secondes) au-delà de la tolérance ; null si à l'heure. */
export function lateSeconds(deadline: string | Date | null) {
  if (!deadline) return null;
  const late = Date.now() - new Date(deadline).getTime();
  return late > GRACE_MS ? Math.round(late / 1000) : null;
}
