import { route } from "@/lib/api";
import { sql } from "@/lib/db";
import { enforceDeadline, loadAttempt, resultsVisible, seededShuffle } from "@/lib/attempts";
import { signedUrl } from "@/lib/storage";

export const GET = route(async (_req, { params, user }) => {
  const loaded = await loadAttempt(params.id, user);
  let { a } = loaded;
  const { isStaff } = loaded;
  if (a.status === "in_progress" && (await enforceDeadline(a))) a = (await loadAttempt(params.id, user)).a;

  const questions = await sql`select * from exam_questions where exam_id = ${a.exam_id} order by position`;
  const answers = await sql`select question_id, answer, file_name, file_path, is_correct, auto_points, manual_points, feedback from exam_answers where attempt_id = ${params.id}`;
  const byQ = new Map(answers.map((x) => [x.question_id as string, x]));
  const order: string[] = Array.isArray(a.question_order) && a.question_order.length ? a.question_order : questions.map((q) => q.id);
  const qById = new Map(questions.map((q) => [q.id as string, q]));
  const ordered = order.map((id) => qById.get(id)).filter(Boolean) as typeof questions;
  // Questions ajoutées après le début de la tentative
  questions.forEach((q) => !order.includes(q.id) && ordered.push(q));

  const submitted = a.status !== "in_progress";
  const showResults = isStaff || (submitted && resultsVisible(a));
  const showCorrect = isStaff || (showResults && a.show_correct_answers);

  const qs = await Promise.all(
    ordered.map(async (q) => {
      const ans = byQ.get(q.id);
      const opts = q.options as { id: string; label: string }[];
      return {
        id: q.id,
        type: q.type,
        prompt: q.prompt,
        points: Number(q.points),
        required: q.required,
        options: a.shuffle_options && !isStaff && q.type !== "true_false" ? seededShuffle(opts, `${params.id}:${q.id}`) : opts,
        attachment_url: q.attachment_path ? await signedUrl(q.attachment_path, 3 * 3600).catch(() => null) : null,
        attachment_name: q.attachment_name,
        answer: ans?.answer ?? null,
        file_name: ans?.file_name ?? null,
        file_url: ans?.file_path && (isStaff || showResults) ? await signedUrl(ans.file_path, 3600).catch(() => null) : null,
        ...(showResults
          ? {
              is_correct: ans?.is_correct ?? null,
              points_awarded: ans?.manual_points ?? ans?.auto_points ?? null,
              auto_points: ans?.auto_points ?? null,
              manual_points: ans?.manual_points ?? null,
              feedback: ans?.feedback ?? null,
            }
          : {}),
        ...(showCorrect ? { correct: q.correct, explanation: q.explanation } : {}),
      };
    })
  );

  const attachments = await sql`select id, title, file_name, mime_type, size_bytes from documents where exam_id = ${a.exam_id} order by created_at`;
  const base = {
    id: a.id,
    exam_id: a.exam_id,
    title: a.title,
    instructions: a.instructions,
    settings: a.settings || {},
    status: a.status,
    started_at: a.started_at,
    deadline_at: a.deadline_at,
    submitted_at: a.submitted_at,
    submit_reason: a.submit_reason,
    violations: a.violations,
    late_seconds: a.late_seconds ?? null,
    /** Close par le serveur à l'heure limite : la copie du navigateur peut encore être envoyée. */
    awaiting_copy: a.status !== "in_progress" && a.submit_reason === "timeout" && !a.client_copy_at,
    server_now: new Date().toISOString(),
    questions: qs,
    attachments,
    results_visible: showResults,
    score: showResults ? a.score : null,
    max_score: a.max_score ?? qs.reduce((s, q) => s + q.points, 0),
  };
  if (!isStaff) return base;

  const [student] = await sql`select id, full_name, matricule, email, avatar_path from users where id = ${a.student_id}`;
  const events = await sql`select id, type, detail, snapshot_path, created_at from attempt_events where attempt_id = ${params.id} order by created_at`;
  const ev = await Promise.all(events.map(async (e) => ({ ...e, snapshot_url: e.snapshot_path ? await signedUrl(e.snapshot_path, 3600).catch(() => null) : null })));
  return { ...base, student, events: ev, last_sync_at: a.last_sync_at ?? null, auto_score: a.auto_score, manual_score: a.manual_score, ip: a.ip, user_agent: a.user_agent };
});
