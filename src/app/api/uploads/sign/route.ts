import { z } from "zod";
import { route, body, bad } from "@/lib/api";
import { createStagedUpload, MAX_UPLOAD_BYTES, storageEnabled } from "@/lib/storage";

/** URL signée pour envoyer un fichier directement au stockage (sans passer par le serveur). */
export const POST = route(async (req, { user }) => {
  const d = await body(req, z.object({ name: z.string().min(1).max(300), size: z.number().int().nonnegative(), type: z.string().max(200).optional() }));
  if (!storageEnabled()) throw bad("Stockage non configuré (SUPABASE_SERVICE_ROLE_KEY manquant)");
  if (d.size > MAX_UPLOAD_BYTES) throw bad(`Fichier trop volumineux (${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} Mo maximum)`);
  return createStagedUpload(user.id, d.name);
});
