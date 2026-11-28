import { route, bad, forbidden } from "@/lib/api";
import { readForm } from "@/lib/upload-server";
import { isAudience, loadForm } from "@/lib/forms";
import { BUCKET_PRIVATE, safeFileName, uploadFile } from "@/lib/storage";

/** Fichier joint à une réponse de formulaire. Renvoie { path, name } à placer dans la réponse. */
export const POST = route(async (req, { params, user }) => {
  const f = await loadForm(params.id);
  if (!(await isAudience(user, f))) throw forbidden();
  const form = await readForm(req, user);
  const file = form.get("file");
  if (!(file instanceof File)) throw bad("Aucun fichier");
  if (file.size > 20 * 1024 * 1024) throw bad("Fichier trop volumineux (max. 20 Mo)");
  const path = `forms/${params.id}/${user.id}/${Date.now()}-${safeFileName(file.name)}`;
  await uploadFile(BUCKET_PRIVATE, path, await file.arrayBuffer(), file.type || "application/octet-stream");
  return { path, name: file.name, size: file.size };
});

/** Envoi + traitement de fichiers : délai étendu (Vercel). */
export const maxDuration = 60;
