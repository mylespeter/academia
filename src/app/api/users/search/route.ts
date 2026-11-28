import { route } from "@/lib/api";
import { sql } from "@/lib/db";

export const GET = route(async (req, { user }) => {
  const q = (req.nextUrl.searchParams.get("q") || "").trim();
  if (q.length < 2) return [];
  const like = `%${q.replace(/[%_]/g, "")}%`;
  return sql`
    select id, full_name, matricule, email, role from users
    where (full_name ilike ${like} or matricule ilike ${like} or email ilike ${like} or username ilike ${like})
    ${user.role === "teacher" ? sql`and role = 'student'` : sql``}
    order by full_name limit 10`;
}, ["teacher"]);
