import { z } from "zod";
import { route, body, assertCourse, HttpError } from "@/lib/api";
import { getSetting, logActivity } from "@/lib/db";
import { courseSheet } from "@/lib/grades";
import { emailEnabled, gradesEmail, runPool, sendMail } from "@/lib/email";

/** Envoie à chaque étudiant sélectionné le relevé de ses cotes pour le cours. */
export const POST = route(async (req, { user }) => {
  const d = await body(
    req,
    z.object({
      course_id: z.string().uuid(),
      student_ids: z.array(z.string().uuid()).min(1).max(2000),
      assessment_ids: z.array(z.string().max(60)).optional(),
      published_only: z.boolean().default(true),
    })
  );
  if (!emailEnabled()) throw new HttpError(503, "E-mail non configuré : renseignez SMTP_HOST, SMTP_USER et SMTP_PASS dans .env");
  await assertCourse(user, d.course_id);
  const sheet = await courseSheet(d.course_id, { publishedOnly: d.published_only });
  const school = await getSetting<{ name?: string }>("school");
  const assessments = d.assessment_ids?.length ? sheet.assessments.filter((a) => d.assessment_ids!.includes(a.id)) : sheet.assessments.filter((a) => a.include_in_sheet);
  const g = new Map(sheet.grades.map((x) => [`${x.assessment_id}:${x.student_id}`, x]));
  const base = process.env.APP_URL || new URL(req.url).origin;

  let sent = 0;
  const failed: { name: string; reason: string }[] = [];
  // 5 envois en parallèle (une classe entière part en quelques secondes)
  type Student = { id: string; email: string | null; full_name: string; first_name: string | null };
  const targets = (sheet.students as unknown as Student[]).filter((x) => d.student_ids.includes(x.id));
  await runPool(targets, 5, async (s) => {
    if (!s.email) {
      failed.push({ name: s.full_name, reason: "pas d'e-mail" });
      return;
    }
    let total = 0;
    let max = 0;
    const rows = assessments.map((a) => {
      const x = g.get(`${a.id}:${s.id}`);
      if (x?.score != null) {
        total += Number(x.score);
        max += Number(a.max_score);
      }
      return { label: a.label as string, score: x?.is_absent ? "Absent" : x?.score != null ? String(x.score) : "—", max: Number(a.max_score) };
    });
    try {
      await sendMail({
        to: s.email,
        subject: `Vos cotes — ${sheet.course.name}`,
        html: gradesEmail(school.name || "Academia", s.first_name || s.full_name, [{ course: `${sheet.course.code} — ${sheet.course.name}`, rows, total: max ? `${Math.round(total * 100) / 100} / ${max}` : undefined }], `${base}/student/grades`),
      });
      sent++;
    } catch (e) {
      failed.push({ name: s.full_name, reason: (e as Error).message });
    }
  });
  await logActivity(user.id, "grades_email", "course", d.course_id, { sent, failed: failed.length });
  return { sent, failed };
}, ["teacher"]);

/** Envoi groupé : délai étendu (Vercel). */
export const maxDuration = 60;
