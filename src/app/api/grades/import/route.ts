import { route, bad, assertCourse } from "@/lib/api";
import { readForm } from "@/lib/upload-server";
import { readSheet } from "@/lib/excel";

/** Analyse d'un fichier de cotes (l'association colonnes → évaluations se fait côté client). */
export const POST = route(async (req, { user }) => {
  const form = await readForm(req, user);
  const file = form.get("file");
  const courseId = String(form.get("course_id") || "");
  if (!courseId) throw bad("course_id requis");
  await assertCourse(user, courseId);
  if (!(file instanceof File)) throw bad("Aucun fichier reçu");
  if (file.size > 10 * 1024 * 1024) throw bad("Fichier trop volumineux (max. 10 Mo)");
  const { headers, rows } = await readSheet(file, { headerHints: ["matricule", "nom", "noms", "interro", "td", "tp", "examen"] });
  return { filename: file.name, headers, rows: rows.slice(0, 5000) };
}, ["teacher"]);

/** Envoi + traitement de fichiers : délai étendu (Vercel). */
export const maxDuration = 60;
