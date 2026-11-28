import { route, bad } from "@/lib/api";
import { readForm } from "@/lib/upload-server";
import { sql } from "@/lib/db";
import { BUCKET_PUBLIC, publicUrl, removeFiles, uploadFile } from "@/lib/storage";
import { emit } from "@/lib/realtime-server";

const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/gif"];

export const POST = route(async (req, { user }) => {
  const form = await readForm(req, user);
  const file = form.get("file");
  // L'admin peut changer la photo d'un autre utilisateur
  const target = user.role === "admin" && typeof form.get("user_id") === "string" ? String(form.get("user_id")) : user.id;
  if (!(file instanceof File)) throw bad("Aucun fichier reçu");
  if (!ALLOWED.includes(file.type)) throw bad("Format accepté : JPG, PNG, WEBP ou GIF");
  if (file.size > 5 * 1024 * 1024) throw bad("Image trop lourde (max. 5 Mo)");
  const ext = file.type.split("/")[1].replace("jpeg", "jpg");
  const path = `${target}/${Date.now()}.${ext}`;
  await uploadFile(BUCKET_PUBLIC, path, await file.arrayBuffer(), file.type);
  const [old] = await sql`select avatar_path from users where id = ${target}`;
  await sql`update users set avatar_path = ${path} where id = ${target}`;
  if (old?.avatar_path) await removeFiles(BUCKET_PUBLIC, [old.avatar_path]).catch(() => {});
  await emit({ scope: "users", ids: [target] });
  return { ok: true, avatar_url: publicUrl(path) };
});

export const DELETE = route(async (_req, { user }) => {
  const [old] = await sql`select avatar_path from users where id = ${user.id}`;
  await sql`update users set avatar_path = null where id = ${user.id}`;
  if (old?.avatar_path) await removeFiles(BUCKET_PUBLIC, [old.avatar_path]).catch(() => {});
  return { ok: true };
});

/** Envoi + traitement de fichiers : délai étendu (Vercel). */
export const maxDuration = 60;
