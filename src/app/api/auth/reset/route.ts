import { z } from "zod";
import { createHash } from "node:crypto";
import { publicRoute, body, bad } from "@/lib/api";
import { sql, logActivity } from "@/lib/db";
import { hashPassword, passwordIssues } from "@/lib/auth";

export const POST = publicRoute(async (req) => {
  const { token, password } = await body(req, z.object({ token: z.string().min(20), password: z.string().max(200) }));
  const issue = passwordIssues(password);
  if (issue) throw bad(issue);
  const hash = createHash("sha256").update(token).digest("hex");
  const [r] = await sql`select id, user_id from password_resets where token_hash = ${hash} and used_at is null and expires_at > now()`;
  if (!r) throw bad("Lien invalide ou expiré. Refaites une demande.");
  const pw = await hashPassword(password);
  await sql.begin(async (tx) => {
    await tx`update users set password_hash = ${pw}, must_change_password = false, failed_logins = 0, locked_until = null where id = ${r.user_id}`;
    await tx`update password_resets set used_at = now() where user_id = ${r.user_id} and used_at is null`;
    await tx`update sessions set revoked_at = now() where user_id = ${r.user_id} and revoked_at is null`;
  });
  await logActivity(r.user_id, "password_reset", "user", r.user_id);
  return { ok: true };
});
