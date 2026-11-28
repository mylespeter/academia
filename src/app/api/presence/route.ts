import { route } from "@/lib/api";
import { sql } from "@/lib/db";

/** Battement de cœur : alimente la colonne "en ligne" (fallback de la présence temps réel). */
export const POST = route(async (_req, { user }) => {
  await sql`update users set last_seen_at = now() where id = ${user.id}`;
  return { ok: true, at: new Date().toISOString() };
});
