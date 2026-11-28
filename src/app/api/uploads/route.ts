import { randomUUID } from "node:crypto";
import { readForm } from "@/lib/upload-server";
import { route, bad } from "@/lib/api";
import { BUCKET_PRIVATE, safeFileName, signedUrl, uploadFile } from "@/lib/storage";

/** Envoi générique (pièce jointe d'une question, image…) → chemin privé + URL signée. */
export const POST = route(async (req, { user }) => {
  const form = await readForm(req, user);
  const file = form.get("file");
  if (!(file instanceof File)) throw bad("Aucun fichier");
  if (file.size > 50 * 1024 * 1024) throw bad("Fichier trop volumineux (max. 50 Mo)");
  const path = `uploads/${user.id}/${randomUUID()}-${safeFileName(file.name)}`;
  await uploadFile(BUCKET_PRIVATE, path, await file.arrayBuffer(), file.type || "application/octet-stream");
  return { path, name: file.name, url: await signedUrl(path, 3600) };
}, ["teacher"]);

/** Envoi + traitement de fichiers : délai étendu (Vercel). */
export const maxDuration = 60;
