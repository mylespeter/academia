import { route, body, assertCourse, notFound, forbidden, defined } from "@/lib/api";
import { sql, logActivity } from "@/lib/db";
import { emit } from "@/lib/realtime-server";
import { examSchema } from "@/lib/schemas";
import { notify, courseStudentIds } from "@/lib/notify";
import { availability } from "@/lib/exams";
import { signedUrl } from "@/lib/storage";

async function load(id: string) {
  const [e] = await sql`
    select e.*, c.code as course_code, c.name as course_name, c.color as course_color
    from exams e join courses c on c.id = e.course_id where e.id = ${id}`;
  if (!e) throw notFound("Examen introuvable");
  return e;
}

async function attachments(id: string) {
  const docs = await sql`select id, title, file_name, mime_type, size_bytes from documents where exam_id = ${id} order by created_at`;
  return docs;
}

export const GET = route(async (_req, { params, user }) => {
  const e = await load(params.id);
  if (user.role === "student") {
    const en = await sql`select 1 from enrollments where course_id = ${e.course_id} and student_id = ${user.id}`;
    if (!en.length || e.status === "draft") throw forbidden();
    const [q] = await sql`select count(*)::int as n, coalesce(sum(points),0)::float as pts from exam_questions where exam_id = ${params.id}`;
    const attempts = await sql`select id, attempt_no, status, started_at, submitted_at, deadline_at, score, max_score from exam_attempts
                               where exam_id = ${params.id} and student_id = ${user.id} order by attempt_no`;
    const av = availability(e);
    const showScore = e.show_results === "immediate" || (e.show_results === "after_close" && av === "closed");
    return {
      id: e.id,
      title: e.title,
      description: e.description,
      instructions: e.instructions,
      status: e.status,
      starts_at: e.starts_at,
      ends_at: e.ends_at,
      duration_minutes: e.duration_minutes,
      max_attempts: e.max_attempts,
      settings: e.settings,
      course_code: e.course_code,
      course_name: e.course_name,
      questions_count: q.n,
      total_points: q.pts,
      availability: av,
      attempts: attempts.map((a) => (showScore ? a : { ...a, score: null })),
      attachments: await attachments(params.id),
    };
  }
  await assertCourse(user, e.course_id);
  const questions = await sql`select * from exam_questions where exam_id = ${params.id} order by position, created_at`;
  const qs = await Promise.all(
    questions.map(async (q) => ({ ...q, attachment_url: q.attachment_path ? await signedUrl(q.attachment_path, 3600).catch(() => null) : null }))
  );
  return { ...e, questions: qs, attachments: await attachments(params.id) };
});

export const PATCH = route(async (req, { params, user }) => {
  const e = await load(params.id);
  await assertCourse(user, e.course_id);
  const d = defined(await body(req, examSchema.partial().omit({ course_id: true })));
  const patch: Record<string, unknown> = { ...d };
  if (d.settings) patch.settings = sql.json({ ...(e.settings || {}), ...d.settings } as never);
  if (Object.keys(patch).length) await sql`update exams set ${sql(patch)} where id = ${params.id}`;
  if (d.status === "published" && e.status !== "published") {
    await notify(await courseStudentIds(e.course_id), {
      title: `Nouveau test disponible : ${e.title}`,
      body: e.course_name,
      link: `/student/exams/${e.id}`,
      type: "exam",
    });
  }
  await logActivity(user.id, "exam_update", "exam", params.id, Object.keys(d));
  await emit({ scope: "exams", ids: [params.id], course_id: e.course_id });
  return { ok: true };
}, ["teacher"]);

export const DELETE = route(async (_req, { params, user }) => {
  const e = await load(params.id);
  await assertCourse(user, e.course_id);
  await sql`delete from exams where id = ${params.id}`;
  await logActivity(user.id, "exam_delete", "exam", params.id);
  await emit({ scope: "exams", ids: [params.id], course_id: e.course_id });
  return { ok: true };
}, ["teacher"]);
