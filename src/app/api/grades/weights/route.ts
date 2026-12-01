import { z } from "zod";
import { route, bad, body, assertCourse } from "@/lib/api";
import { sql, logActivity } from "@/lib/db";
import { emit } from "@/lib/realtime-server";

/**
 * Pondération d'un cours par type d'évaluation (en %, total = 100).
 * Liste vide = pas de pondération (calcul par coefficient de chaque évaluation).
 */
export const PUT = route(async (req, { user }) => {
  const d = await body(
    req,
    z.object({
      course_id: z.string().uuid(),
      weights: z.array(z.object({ category_key: z.string().min(1).max(60), percent: z.number().min(0).max(100) })).max(50),
    })
  );
  await assertCourse(user, d.course_id);
  const list = d.weights.filter((w) => w.percent > 0);
  const sum = Math.round(list.reduce((t, w) => t + w.percent, 0) * 100) / 100;
  if (list.length && sum !== 100) throw bad(`Le total doit faire 100 % (actuellement ${sum} %)`);
  await sql.begin(async (tx) => {
    await tx`delete from course_weights where course_id = ${d.course_id}`;
    if (list.length) {
      await tx`insert into course_weights ${tx(
        list.map((w) => ({ course_id: d.course_id, category_key: w.category_key, percent: w.percent })),
        "course_id",
        "category_key",
        "percent"
      )}`;
    }
  });
  await logActivity(user.id, "course_weights", "course", d.course_id, { weights: list });
  await emit({ scope: "assessments", course_id: d.course_id });
  return { ok: true, weights: list };
}, ["teacher"]);
