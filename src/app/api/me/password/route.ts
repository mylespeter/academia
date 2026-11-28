import { z } from "zod";
import { route, body, bad } from "@/lib/api";
import { sql, logActivity } from "@/lib/db";
import { hashPassword, passwordIssues, verifyPassword, refreshSessionCookie } from "@/lib/auth";

export const POST = route(async (req, { user }) => {
  const { current, password } = await body(req, z.object({ current: z.string().optional(), password: z.string().max(200) }));
  const issue = passwordIssues(password);
  if (issue) throw bad(issue);
  const [u] = await sql`select password_hash, must_change_password from users where id = ${user.id}`;
  if (!u.must_change_password) {
    if (!current || !(await verifyPassword(current, u.password_hash))) throw bad("Mot de passe actuel incorrect");
  }
  await sql`update users set password_hash = ${await hashPassword(password)}, must_change_password = false where id = ${user.id}`;
  // Révoque les autres sessions
  await sql`update sessions set revoked_at = now() where user_id = ${user.id} and id <> ${user.sid} and revoked_at is null`;
  await refreshSessionCookie({ ...user, must_change_password: false });
  await logActivity(user.id, "password_change", "user", user.id);
  return { ok: true };
});
