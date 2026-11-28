/**
 * Initialisation côté Node uniquement (importé par instrumentation.ts) :
 * crée / met à jour automatiquement le schéma Supabase et le compte admin.
 */
import { ensureSchema } from "./lib/db";

if (!process.env.DATABASE_URL) {
  console.warn("[db] DATABASE_URL absent — vérifiez votre fichier .env.local (à la racine du projet)");
} else {
  ensureSchema().catch((e) => console.error("[db] initialisation du schéma impossible :", (e as Error).message));
}
