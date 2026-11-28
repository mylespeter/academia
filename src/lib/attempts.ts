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
