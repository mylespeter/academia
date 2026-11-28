import { z } from "zod";
import { route, body, assertCourse, notFound, bad } from "@/lib/api";
import { sql } from "@/lib/db";
import { emit } from "@/lib/realtime-server";
import { questionSchema } from "@/lib/schemas";

/** Remplace l'ensemble des questions (ordre = position dans la liste). */
export const PUT = route(async (req, { params, user }) => {
  const [e] = await sql`select course_id, status from exams where id = ${params.id}`;
  if (!e) throw notFound("Examen introuvable");
  await assertCourse(user, e.course_id);
  const { questions } = await body(req, z.object({ questions: z.array(questionSchema).max(300) }));

  for (const q of questions) {
    if (["single", "multiple"].includes(q.type) && q.options.length < 2) throw bad(`Question « ${q.prompt.slice(0, 40)} » : au moins 2 options`);
    if (["single", "true_false"].includes(q.type) && (!Array.isArray(q.correct) || q.correct.length !== 1)) throw bad(`Question « ${q.prompt.slice(0, 40)} » : indiquez la bonne réponse`);
    if (q.type === "multiple" && (!Array.isArray(q.correct) || !q.correct.length)) throw bad(`Question « ${q.prompt.slice(0, 40)} » : cochez au moins une bonne réponse`);
  }

  await sql.begin(async (tx) => {
    const keep = questions.filter((q) => q.id).map((q) => q.id!);
    if (keep.length) await tx`delete from exam_questions where exam_id = ${params.id} and id not in ${tx(keep)}`;
    else await tx`delete from exam_questions where exam_id = ${params.id}`;
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      const vals = {
        exam_id: params.id,
        position: i,
        type: q.type,
        prompt: q.prompt,
        options: tx.json(q.options as never),
        correct: q.correct === undefined || q.correct === null ? null : tx.json(q.correct as never),
        points: q.points,
        explanation: q.explanation ?? null,
        required: q.required,
        attachment_path: q.attachment_path ?? null,
        attachment_name: q.attachment_name ?? null,
      };
      if (q.id) {
        const r = await tx`update exam_questions set ${tx(vals as never)} where id = ${q.id} and exam_id = ${params.id} returning id`;
        if (!r.length) await tx`insert into exam_questions ${tx({ ...vals, id: q.id } as never)}`;
      } else {
        await tx`insert into exam_questions ${tx(vals as never)}`;
      }
    }
  });
  await emit({ scope: "exams", ids: [params.id], course_id: e.course_id });
  return { ok: true, count: questions.length };
}, ["teacher"]);
