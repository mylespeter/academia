import { z } from "zod";
import { publicRoute, body, HttpError } from "@/lib/api";
import { sql, getSetting, logActivity } from "@/lib/db";
import { createSession, verifyPassword } from "@/lib/auth";
import { homeFor } from "@/lib/auth/jwt";

export const POST = publicRoute(async (req) => {
  const { identifier, password, next } = await body(
    req,
    z.object({ identifier: z.string().trim().min(1).max(200), password: z.string().min(1).max(200), next: z.string().optional() })
  );
  const sec = await getSetting<{ max_failed_logins?: number; lock_minutes?: number }>("security");
  const maxFails = sec.max_failed_logins ?? 8;
  const lockMin = sec.lock_minutes ?? 15;

  const id = identifier.toLowerCase();
  const [u] = await sql`
    select id, role, first_name, last_name, password_hash, is_active, must_change_password, locked_until, failed_logins
    from users
    where lower(username) = ${id} or lower(email) = ${id} or lower(matricule) = ${id}
    limit 1`;

  if (!u) {
    await verifyPassword(password, null); // temps de réponse constant (calcul sur une empreinte factice)
    throw new HttpError(401, "Identifiant ou mot de passe incorrect");
  }
  if (u.locked_until && new Date(u.locked_until) > new Date()) {
    const mins = Math.ceil((new Date(u.locked_until).getTime() - Date.now()) / 60000);
    throw new HttpError(423, `Compte temporairement verrouillé. Réessayez dans ${mins} min.`);
  }
  const ok = await verifyPassword(password, u.password_hash);
  if (!ok) {
    const fails = (u.failed_logins ?? 0) + 1;
    await sql`update users set failed_logins = ${fails},
      locked_until = ${fails >= maxFails ? new Date(Date.now() + lockMin * 60000) : null} where id = ${u.id}`;
    throw new HttpError(401, "Identifiant ou mot de passe incorrect");
  }
  if (!u.is_active) throw new HttpError(403, "Ce compte est désactivé. Contactez l'administration.");

  await sql`update users set failed_logins = 0, locked_until = null, last_login_at = now(), last_seen_at = now() where id = ${u.id}`;
  await createSession(u as never);
  await logActivity(u.id, "login", "user", u.id);

  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : null;
  return { ok: true, role: u.role, redirect: u.must_change_password ? "/change-password" : safeNext || homeFor(u.role) };
});
