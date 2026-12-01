import { route, assertCourse, bad, searchParams } from "@/lib/api";
import { sql } from "@/lib/db";

/** Étudiants inscrits à un cours : sert à l'aperçu de la répartition (calculée dans le navigateur). */
export const GET = route(async (req, { user }) => {
  const courseId = searchParams(req).get("course_id");
  if (!courseId) throw bad("Cours manquant");
  await assertCourse(user, courseId);
  return sql`
    select u.id, u.full_name, u.matricule from enrollments e join users u on u.id = e.student_id
    where e.course_id = ${courseId} and u.role = 'student' and u.is_active
    order by u.full_name`;
}, ["teacher"]);
