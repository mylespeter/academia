import { route } from "@/lib/api";
import { searchStudents } from "@/lib/students";

/** Autocomplétion : matricule, nom, postnom, prénom, nom d'utilisateur ou e-mail. */
export const GET = route(async (req, { user }) => {
  const q = req.nextUrl.searchParams.get("q") || "";
  const limit = Math.min(20, Math.max(1, Number(req.nextUrl.searchParams.get("limit")) || 8));
  return searchStudents(user, q, limit);
}, ["teacher"]);
