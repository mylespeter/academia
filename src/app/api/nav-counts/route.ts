import { route } from "@/lib/api";
import { sql } from "@/lib/db";

export const GET = route(async (_req, { user }) => {
  // Une seule requête pour les deux compteurs
  const [r] = await sql`
    select
      (select count(*)::int from notifications where user_id = ${user.id} and read_at is null) as notifications,
      ${
        user.role === "admin"
          ? sql`(select count(*)::int from exam_attempts where status = 'pending_review')`
          : user.role === "teacher"
            ? sql`(select count(*)::int from exam_attempts a join exams e on e.id = a.exam_id
                join course_teachers ct on ct.course_id = e.course_id and ct.user_id = ${user.id}
                where a.status = 'pending_review')`
            : sql`0`
      } as pending`;
  return { notifications: r.notifications as number, pending: r.pending as number };
});
