import { z } from "zod";
import { route, body } from "@/lib/api";
import { sql } from "@/lib/db";
import { emit } from "@/lib/realtime-server";

/** Remplace la liste des enseignants du cours (admin). */
export const PUT = route(async (req, { params }) => {
  const d = await body(req, z.object({ user_ids: z.array(z.string().uuid()) }));
  await sql.begin(async (tx) => {
    await tx`delete from course_teachers where course_id = ${params.id}`;
    if (d.user_ids.length) {
      const valid = await tx`select id from users where id in ${tx(d.user_ids)} and role in ('teacher','admin')`;
      if (valid.length) await tx`insert into course_teachers ${tx(valid.map((v) => ({ course_id: params.id, user_id: v.id })))}`;
    }
  });
  await emit({ scope: "courses", ids: [params.id], course_id: params.id });
  return { ok: true };
}, ["admin"]);
