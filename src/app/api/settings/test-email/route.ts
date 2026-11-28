import { route, bad } from "@/lib/api";
import { getSetting } from "@/lib/db";
import { layout, sendMail } from "@/lib/email";

export const POST = route(async (_req, { user }) => {
  if (!user.email) throw bad("Votre compte n'a pas d'adresse e-mail");
  const school = await getSetting<{ name?: string }>("school");
  await sendMail({
    to: user.email,
    subject: "Test de configuration e-mail",
    html: layout(school.name || "Academia", "Configuration réussie ✅", "<p>Si vous lisez ce message, l'envoi d'e-mails fonctionne.</p>"),
  });
  return { ok: true, to: user.email };
}, ["admin"]);
