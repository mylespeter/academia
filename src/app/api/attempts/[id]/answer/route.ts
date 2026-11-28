import { z } from "zod";
import { route, body, bad } from "@/lib/api";
import { sql } from "@/lib/db";
import { assertWritable } from "@/lib/attempts";

/** Sauvegarde automatique d'une ou plusieurs réponses. */
export const PUT = route(async (req, { params, user }) => {
  const a = await assertWritable(params.id, user);
  const d = await body(
    req,
    z.object({
      answers: z
        .array(z.object({ question_id: z.string().uuid(), answer: z.union([z.string().max(50000), z.array(z.string().max(100)).max(50), z.number(), z.null()]) }))
        .min(1)
        .max(300),
    })
  );
  const valid = new Set((await sql`select id from exam_questions where exam_id = ${a.exam_id}`).map((q) => q.id as string));
  for (const x of d.answers) {
    if (!valid.has(x.question_id)) throw bad("Question inconnue");
    await sql`
      insert into exam_answers (attempt_id, question_id, answer, updated_at)
      values (${params.id}, ${x.question_id}, ${x.answer === null ? null : sql.json(x.answer as never)}, now())
      on conflict (attempt_id, question_id) do update set answer = excluded.answer, updated_at = now()`;
  }
  return { ok: true, saved_at: new Date().toISOString() };
});

/** Même chose en POST : utilisé par navigator.sendBeacon à la fermeture de la page. */
export const POST = PUT;
