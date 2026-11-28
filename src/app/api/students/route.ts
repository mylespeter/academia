import { route } from "@/lib/api";
import { listStudents } from "@/lib/students";

/** Liste des étudiants visibles (admin : tous ; enseignant : ceux de ses cours). */
export const GET = route(async (req, { user }) => {
  return listStudents(user, req.nextUrl.searchParams.get("course_id"));
}, ["teacher"]);
