import "server-only";
import type { NextRequest } from "next/server";
import { takeStagedFile } from "./storage";

/**
 * Remplace `req.formData()` dans les routes qui reçoivent des fichiers.
 * Les fichiers envoyés directement au stockage (champ « <nom>__staged ») sont
 * remis dans le formulaire sous leur nom d'origine, sous forme de StagedFile :
 * la route fonctionne comme avant, et uploadFile() se contente de déplacer
 * le fichier dans Supabase (aucun octet ne passe par Vercel).
 */
export async function readForm(req: NextRequest | Request, user: { id: string }) {
  const form = await req.formData();
  for (const [key, value] of [...form.entries()]) {
    if (!key.endsWith("__staged") || typeof value !== "string") continue;
    const staged = JSON.parse(value) as { path: string; name: string; type?: string; size?: number };
    const file = takeStagedFile(user.id, staged);
    form.delete(key);
    form.set(key.slice(0, -"__staged".length), file);
  }
  return form;
}
