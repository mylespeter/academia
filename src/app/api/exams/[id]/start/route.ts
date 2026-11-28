import { route, notFound, forbidden, bad } from "@/lib/api";
import { sql } from "@/lib/db";
import { availability, finalizeAttempt, shuffle } from "@/lib/exams";
import { emit } from "@/lib/realtime-server";

/** Démarre (ou reprend) une tentative pour l'étudiant connecté. */
export const POST = route(async (req, { params, user }) => {
  const [e] = await sql`select * from exams where id = ${params.id}`;
  if (!e) throw notFound("Examen introuvable");
  const en = await sql`select 1 from enrollments where course_id = ${e.course_id} and student_id = ${user.id}`;
  if (!en.length && user.role !== "admin") throw forbidden("Vous n'êtes pas inscrit à ce cours");

  // Reprise d'une tentative en cours
  const [open] = await sql`select id, deadline_at from exam_attempts where exam_id = ${params.id} and student_id = ${user.id} and status = 'in_progress'`;
  if (open) {
    if (!open.deadline_at || new Date(open.deadline_at) > new Date()) return { attempt_id: open.id, resumed: true };
    await finalizeAttempt(open.id, "timeout"); // temps écoulé : on clôture l'ancienne tentative
  }

  const av = availability(e);
  if (av === "upcoming") throw bad("Ce test n'est pas encore ouvert");
  if (av !== "open") throw bad("Ce test est fermé");

  const [{ n }] = await sql`select count(*)::int as n from exam_attempts where exam_id = ${params.id} and student_id = ${user.id}`;
  if (n >= e.max_attempts) throw bad("Nombre maximum de tentatives atteint");

  const qs = await sql`select id from exam_questions where exam_id = ${params.id} order by position`;
  if (!qs.length) throw bad("Ce test ne contient aucune question");
  const order = e.shuffle_questions ? shuffle(qs.map((q) => q.id as string)) : qs.map((q) => q.id as string);

  const now = Date.now();
  let deadline: Date | null = e.duration_minutes ? new Date(now + e.duration_minutes * 60000) : null;
  if (e.ends_at) {
    const end = new Date(e.ends_at);
    if (!deadline || end < deadline) deadline = end;
  }
  const [a] = await sql`
    insert into exam_attempts (exam_id, student_id, attempt_no, deadline_at, question_order, ip, user_agent)
    values (${params.id}, ${user.id}, ${n + 1}, ${deadline}, ${sql.json(order)}, ${req.headers.get("x-forwarded-for")?.split(",")[0] ?? null}, ${req.headers.get("user-agent")?.slice(0, 300) ?? null})
    returning id`;
  await emit({ scope: "attempts", ids: [a.id], course_id: e.course_id, exam_id: e.id, user_ids: [user.id] });
  return { attempt_id: a.id, resumed: false };
});
