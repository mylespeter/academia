import { NextResponse } from "next/server";
import { route, forbidden, notFound, canManageCourse } from "@/lib/api";
import { sql } from "@/lib/db";
import { signedUrl } from "@/lib/storage";

/** Téléchargement sécurisé : vérification des droits puis redirection vers une URL signée (2 min). */
export const GET = route(async (req, { params, user }) => {
  const [d] = await sql`
    select d.*, e.course_id as exam_course, e.status as exam_status
    from documents d left join exams e on e.id = d.exam_id where d.id = ${params.id}`;
  if (!d) throw notFound("Document introuvable");
  const course = d.course_id || d.exam_course;
  let ok = user.role === "admin" || d.owner_id === user.id || d.visibility === "public";
  if (!ok && course && (await canManageCourse(user, course))) ok = true;
  if (!ok && d.visibility === "staff" && user.role === "teacher") ok = true;
  if (!ok && user.role === "student" && course && d.visibility !== "private" && d.visibility !== "staff") {
    const en = await sql`select 1 from enrollments where course_id = ${course} and student_id = ${user.id}`;
    ok = en.length > 0 && (!d.exam_id || d.exam_status !== "draft");
  }
  if (!ok) throw forbidden();
  const inline = req.nextUrl.searchParams.get("inline") === "1";
  return NextResponse.redirect(await signedUrl(d.file_path, 120, inline ? undefined : d.file_name));
});
