import { route } from "@/lib/api";
import { sql } from "@/lib/db";

export const GET = route(async (_req, { user }) => {
  const [n] = await sql`select count(*)::int as c from notifications where user_id = ${user.id} and read_at is null`;
  let pending = 0;
  if (user.role === "admin") {
    const [p] = await sql`select count(*)::int as c from exam_attempts where status = 'pending_review'`;
    pending = p.c;
  } else if (user.role === "teacher") {
    const [p] = await sql`
      select count(*)::int as c from exam_attempts a join exams e on e.id = a.exam_id
      join course_teachers ct on ct.course_id = e.course_id and ct.user_id = ${user.id}
      where a.status = 'pending_review'`;
    pending = p.c;
  }
  return { notifications: n.c, pending };
});
