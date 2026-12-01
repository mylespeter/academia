import { route, assertCourse, notFound } from "@/lib/api";
import { sql } from "@/lib/db";
import { publicUrl } from "@/lib/storage";
import { enforceDeadline } from "@/lib/attempts";

/** Liste des copies (temps réel côté enseignant). */
export const GET = route(async (_req, { params, user }) => {
  const [e] = await sql`select course_id from exams where id = ${params.id}`;
  if (!e) throw notFound();
  await assertCourse(user, e.course_id);
  // Clôture des tentatives expirées
  const expired = await sql`select id, status, deadline_at from exam_attempts where exam_id = ${params.id} and status = 'in_progress' and deadline_at < now() - interval '30 seconds'`;
  for (const x of expired) await enforceDeadline(x as never);
  const rows = await sql`
    select a.id, a.attempt_no, a.status, a.started_at, a.submitted_at, a.deadline_at, a.score, a.max_score, a.auto_score, a.manual_score,
           a.violations, a.submit_reason, a.late_seconds, a.last_sync_at, a.graded_at,
           u.id as student_id, u.full_name, u.matricule, u.email, u.avatar_path, u.last_seen_at,
           (select count(*)::int from exam_answers x where x.attempt_id = a.id and (x.answer is not null or x.file_path is not null)) as answered,
           (select count(*)::int from attempt_events ev where ev.attempt_id = a.id and ev.snapshot_path is not null) as snapshots
    from exam_attempts a join users u on u.id = a.student_id
    where a.exam_id = ${params.id}
    order by a.started_at desc`;
  const notStarted = await sql`
    select u.id as student_id, u.full_name, u.matricule, u.email, u.avatar_path
    from enrollments en join users u on u.id = en.student_id
    where en.course_id = ${e.course_id} and not exists (select 1 from exam_attempts a where a.exam_id = ${params.id} and a.student_id = u.id)
    order by u.full_name`;
  return {
    attempts: rows.map((r) => ({ ...r, avatar_url: publicUrl(r.avatar_path) })),
    not_started: notStarted.map((r) => ({ ...r, avatar_url: publicUrl(r.avatar_path) })),
  };
}, ["teacher"]);
