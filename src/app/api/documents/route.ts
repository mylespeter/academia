import { route, bad, forbidden, canManageCourse, managedCourseIds } from "@/lib/api";
import { readForm } from "@/lib/upload-server";
import { sql, logActivity } from "@/lib/db";
import { emit } from "@/lib/realtime-server";
import { notify, courseStudentIds } from "@/lib/notify";
import { BUCKET_PRIVATE, safeFileName, uploadFile } from "@/lib/storage";

const NIL = "00000000-0000-0000-0000-000000000000";

export const GET = route(async (req, { user }) => {
  const p = req.nextUrl.searchParams;
  const courseId = p.get("course_id");
  const examId = p.get("exam_id");
  const mine = p.get("scope") === "mine";
  const base = sql`
    select d.id, d.title, d.description, d.file_name, d.mime_type, d.size_bytes, d.course_id, d.exam_id, d.visibility, d.owner_id, d.created_at,
           c.code as course_code, c.name as course_name, x.title as exam_title,
           o.first_name || ' ' || o.last_name as owner_name
    from documents d
    left join courses c on c.id = d.course_id
    left join exams x on x.id = d.exam_id
    left join users o on o.id = d.owner_id`;
  const extra = sql`${courseId ? sql`and d.course_id = ${courseId}` : sql``} ${examId ? sql`and d.exam_id = ${examId}` : sql``}`;

  if (mine) return sql`${base} where d.owner_id = ${user.id} ${extra} order by d.created_at desc`;
  if (user.role === "admin") return sql`${base} where true ${extra} order by d.created_at desc`;
  if (user.role === "teacher") {
    const ids = (await managedCourseIds(user)) ?? [];
    const list = ids.length ? ids : [NIL];
    return sql`${base} where (d.owner_id = ${user.id} or d.visibility in ('public','staff') or d.course_id in ${sql(list)}
                or d.exam_id in (select id from exams where course_id in ${sql(list)})) ${extra} order by d.created_at desc`;
  }
  return sql`${base} where (
      d.owner_id = ${user.id}
      or d.visibility = 'public'
      or (d.visibility = 'course' and d.exam_id is null and d.course_id in (select course_id from enrollments where student_id = ${user.id}))
      or (d.exam_id is not null and d.exam_id in (select e.id from exams e join enrollments en on en.course_id = e.course_id and en.student_id = ${user.id} where e.status <> 'draft'))
    ) ${extra} order by d.created_at desc`;
});

export const POST = route(async (req, { user }) => {
  const form = await readForm(req, user);
  const file = form.get("file");
  if (!(file instanceof File)) throw bad("Aucun fichier");
  if (file.size > 50 * 1024 * 1024) throw bad("Fichier trop volumineux (max. 50 Mo)");
  const courseId = (form.get("course_id") as string) || null;
  const examId = (form.get("exam_id") as string) || null;
  let visibility = (form.get("visibility") as string) || (courseId || examId ? "course" : "private");
  if (!["public", "course", "staff", "private"].includes(visibility)) visibility = "private";

  if (user.role === "student") {
    if (courseId || examId) throw forbidden("Les étudiants ne peuvent déposer que des documents personnels");
    visibility = "private";
  }
  let effectiveCourse = courseId;
  if (examId) {
    const [e] = await sql`select course_id from exams where id = ${examId}`;
    if (!e) throw bad("Examen introuvable");
    effectiveCourse = e.course_id;
  }
  if (effectiveCourse && !(await canManageCourse(user, effectiveCourse))) throw forbidden("Vous ne gérez pas ce cours");
  if (visibility === "public" && user.role !== "admin") visibility = effectiveCourse ? "course" : "staff";

  const path = `documents/${effectiveCourse || user.id}/${Date.now()}-${safeFileName(file.name)}`;
  await uploadFile(BUCKET_PRIVATE, path, await file.arrayBuffer(), file.type || "application/octet-stream");
  const [d] = await sql`
    insert into documents (title, description, file_path, file_name, mime_type, size_bytes, course_id, exam_id, visibility, owner_id)
    values (${(form.get("title") as string) || file.name}, ${(form.get("description") as string) || null}, ${path}, ${file.name},
            ${file.type || null}, ${file.size}, ${examId ? null : courseId}, ${examId}, ${visibility}, ${user.id})
    returning id`;
  if (courseId && !examId && visibility === "course") {
    const [c] = await sql`select name from courses where id = ${courseId}`;
    await notify(await courseStudentIds(courseId), { title: "Nouveau document", body: `${(form.get("title") as string) || file.name} — ${c?.name}`, link: "/student/documents", type: "document" });
  }
  await logActivity(user.id, "document_upload", "document", d.id);
  await emit({ scope: "documents", ids: [d.id], course_id: effectiveCourse });
  return { id: d.id };
});

/** Envoi + traitement de fichiers : délai étendu (Vercel). */
export const maxDuration = 60;
