import "server-only";
import { sql } from "./db";
import { forbidden, notFound } from "./api";
import { APPS, appByKey } from "./apps";
import type { SessionUser } from "./auth";

/**
 * Applications accessibles :
 * - personnel (admin, enseignant) : toutes (aperçu, préparation des cours) ;
 * - étudiant : celles activées pour sa promotion.
 */
export async function appsForUser(user: SessionUser) {
  if (user.role !== "student") return APPS.map((a) => ({ ...a, enabled: true }));
  if (!user.promotion) return [];
  const rows = await sql`select app_key from app_access where promotion = ${user.promotion} and enabled`;
  const on = new Set(rows.map((r) => r.app_key as string));
  return APPS.filter((a) => on.has(a.key)).map((a) => ({ ...a, enabled: true }));
}

export async function assertAppAccess(user: SessionUser, key: string) {
  const app = appByKey(key);
  if (!app) throw notFound("Application introuvable");
  const list = await appsForUser(user);
  if (!list.some((a) => a.key === key)) throw forbidden("Cette application n'est pas activée pour votre promotion");
  return app;
}
