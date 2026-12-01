import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { sql, ensureSchema, hashPasswordDb, verifyPasswordDb, withDbRetry } from "../db";
import { publicUrl } from "../storage";
import { SESSION_COOKIE, SESSION_DAYS, signSession, verifySession, type Role } from "./jwt";

export interface SessionUser {
  id: string;
  sid: string;
  username: string;
  email: string | null;
  matricule: string | null;
  role: Role;
  first_name: string;
  middle_name: string;
  last_name: string;
  full_name: string;
  promotion: string | null;
  title: string | null;
  avatar_url: string | null;
  must_change_password: boolean;
}

/** Hachage / vérification exécutés dans Postgres (pgcrypto) : aucun CPU consommé sur Vercel. */
export const hashPassword = (pw: string) => hashPasswordDb(pw);
export const verifyPassword = (pw: string, hash: string | null | undefined) => verifyPasswordDb(pw, hash);

/** Règles de mot de passe. Pour l'instant : aucune restriction, seulement non vide. */
export function passwordIssues(pw: string): string | null {
  if (!pw || !pw.trim()) return "Le mot de passe ne peut pas être vide";
  return null;
}

export function displayName(u: { first_name?: string | null; last_name?: string | null; middle_name?: string | null }) {
  return [u.first_name, u.last_name].filter(Boolean).join(" ") || "Utilisateur";
}

export async function createSession(user: { id: string; role: Role; first_name: string; last_name: string; must_change_password: boolean }) {
  const h = await headers();
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
  const [s] = await sql`
    insert into sessions (user_id, user_agent, ip, expires_at)
    values (${user.id}, ${h.get("user-agent")?.slice(0, 300) ?? null}, ${h.get("x-forwarded-for")?.split(",")[0] ?? null}, ${expires})
    returning id`;
  const token = await signSession({
    sub: user.id,
    sid: s.id,
    role: user.role,
    name: displayName(user),
    mcp: user.must_change_password || undefined,
  });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const claims = await verifySession(jar.get(SESSION_COOKIE)?.value);
  if (claims) await sql`update sessions set revoked_at = now() where id = ${claims.sid}`.catch(() => {});
  jar.delete(SESSION_COOKIE);
}

/** Utilisateur courant (vérifié en base : session active + compte actif). Mis en cache par requête. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const claims = await verifySession(jar.get(SESSION_COOKIE)?.value);
  if (!claims) return null;
  await ensureSchema();
  // Une seule requête : vérifie la session ET met à jour « vu à » (au plus toutes les 2 min).
  // Remplace l'ancien battement de cœur /api/presence (1 appel serveur par minute et par utilisateur).
  // Lecture + simple mise à jour de « vu à » : sans risque de relancer après une coupure réseau
  const rows = await withDbRetry(() => sql`
    with me as (
      select u.id, u.username, u.email, u.matricule, u.role, u.first_name, u.middle_name, u.last_name, u.full_name,
             u.promotion, u.title, u.avatar_path, u.must_change_password, u.last_seen_at
      from sessions s join users u on u.id = s.user_id
      where s.id = ${claims.sid} and s.user_id = ${claims.sub} and s.revoked_at is null
        and s.expires_at > now() and u.is_active
    ), touch as (
      update users set last_seen_at = now()
      where id = (select id from me) and (last_seen_at is null or last_seen_at < now() - interval '2 minutes')
    )
    select * from me`);
  const u = rows[0];
  if (!u) return null;
  return {
    id: u.id,
    sid: claims.sid,
    username: u.username,
    email: u.email,
    matricule: u.matricule,
    role: u.role,
    first_name: u.first_name,
    middle_name: u.middle_name,
    last_name: u.last_name,
    full_name: u.full_name,
    promotion: u.promotion,
    title: u.title,
    avatar_url: publicUrl(u.avatar_path),
    must_change_password: u.must_change_password,
  };
});

/** Re-signe le cookie (ex. après changement de mot de passe, pour retirer le drapeau "mcp"). */
export async function refreshSessionCookie(user: SessionUser) {
  const jar = await cookies();
  const token = await signSession({
    sub: user.id,
    sid: user.sid,
    role: user.role,
    name: displayName(user),
    mcp: user.must_change_password || undefined,
  });
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(Date.now() + SESSION_DAYS * 864e5),
  });
}
