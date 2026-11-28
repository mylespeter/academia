import { z } from "zod";
import { randomBytes, createHash } from "node:crypto";
import { publicRoute, body, HttpError } from "@/lib/api";
import { sql, getSetting } from "@/lib/db";
import { emailEnabled, resetPasswordEmail, sendMail } from "@/lib/email";

export const POST = publicRoute(async (req) => {
  const { identifier } = await body(req, z.object({ identifier: z.string().trim().min(2).max(200) }));
  if (!emailEnabled()) throw new HttpError(503, "L'envoi d'e-mails n'est pas configuré. Contactez l'administration.");
  const id = identifier.toLowerCase();
  const [u] = await sql`
    select id, email, first_name, last_name from users
    where (lower(email) = ${id} or lower(username) = ${id} or lower(matricule) = ${id}) and is_active and email is not null
    limit 1`;
  // Réponse identique que le compte existe ou non (pas d'énumération de comptes)
  if (u) {
    const recent = await sql`select 1 from password_resets where user_id = ${u.id} and created_at > now() - interval '2 minutes'`;
    if (!recent.length) {
      const token = randomBytes(32).toString("hex");
      const hash = createHash("sha256").update(token).digest("hex");
      await sql`insert into password_resets (user_id, token_hash, expires_at) values (${u.id}, ${hash}, now() + interval '60 minutes')`;
      const school = await getSetting<{ name?: string }>("school");
      const base = process.env.APP_URL || new URL(req.url).origin;
      const link = `${base}/reset-password?token=${token}`;
      await sendMail({
        to: u.email,
        subject: "Réinitialisation de votre mot de passe",
        html: resetPasswordEmail(school.name || "Academia", `${u.first_name} ${u.last_name}`, link),
      });
    }
  }
  return { ok: true, message: "Si un compte correspond, un e-mail de réinitialisation a été envoyé." };
});
