import { route, bad } from "@/lib/api";
import { readForm } from "@/lib/upload-server";
import { sql } from "@/lib/db";
import { assertWritable } from "@/lib/attempts";
import { BUCKET_PRIVATE, safeFileName, uploadFile, removeFiles } from "@/lib/storage";

/** Dépôt d'un fichier en réponse à une question de type "fichier". */
export const POST = route(async (req, { params, user }) => {
  const a = await assertWritable(params.id, user);
  const form = await readForm(req, user);
  const qid = String(form.get("question_id") || "");
  const file = form.get("file");
  if (!(file instanceof File)) throw bad("Aucun fichier");
  if (file.size > 25 * 1024 * 1024) throw bad("Fichier trop volumineux (max. 25 Mo)");
  const [q] = await sql`select id, type from exam_questions where id = ${qid} and exam_id = ${a.exam_id}`;
  if (!q || q.type !== "file") throw bad("Question invalide");
  const path = `attempts/${params.id}/${qid}/${Date.now()}-${safeFileName(file.name)}`;
  await uploadFile(BUCKET_PRIVATE, path, await file.arrayBuffer(), file.type || "application/octet-stream");
  const [old] = await sql`select file_path from exam_answers where attempt_id = ${params.id} and question_id = ${qid}`;
  await sql`
    insert into exam_answers (attempt_id, question_id, file_path, file_name, updated_at)
    values (${params.id}, ${qid}, ${path}, ${file.name}, now())
    on conflict (attempt_id, question_id) do update set file_path = excluded.file_path, file_name = excluded.file_name, updated_at = now()`;
  if (old?.file_path) await removeFiles(BUCKET_PRIVATE, [old.file_path]).catch(() => {});
  return { ok: true, file_name: file.name };
});

/** Envoi + traitement de fichiers : délai étendu (Vercel). */
export const maxDuration = 60;
