import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

let transporter: Transporter | null = null;

export function emailEnabled() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransport() {
  if (!emailEnabled()) throw new Error("E-mail non configuré : renseignez SMTP_HOST, SMTP_USER, SMTP_PASS");
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 587);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      // Connexions réutilisées : envoi groupé rapide (important sur Vercel, où le temps d'exécution est limité)
      pool: true,
      maxConnections: 5,
      maxMessages: 100,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }
  return transporter;
}

export async function sendMail(opts: { to: string; subject: string; html: string; text?: string }) {
  const from = process.env.SMTP_FROM || process.env.SMTP_USER!;
  await getTransport().sendMail({ from, ...opts, text: opts.text ?? opts.html.replace(/<[^>]+>/g, " ") });
}

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function layout(school: string, title: string, body: string) {
  return `<!doctype html><html><body style="margin:0;background:#f4f6fb;font-family:Segoe UI,Arial,sans-serif;color:#0f172a">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
  <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0">
    <tr><td style="background:#0b2a5b;padding:20px 28px;color:#fff;font-size:18px;font-weight:600">${esc(school)}</td></tr>
    <tr><td style="padding:28px">
      <h1 style="font-size:20px;margin:0 0 16px">${esc(title)}</h1>
      ${body}
    </td></tr>
    <tr><td style="padding:16px 28px;background:#f8fafc;color:#64748b;font-size:12px">Message automatique — merci de ne pas répondre.</td></tr>
  </table></td></tr></table></body></html>`;
}

export function resetPasswordEmail(school: string, name: string, link: string) {
  return layout(
    school,
    "Réinitialisation du mot de passe",
    `<p>Bonjour ${esc(name)},</p>
     <p>Une demande de réinitialisation de votre mot de passe a été effectuée. Ce lien est valable 60 minutes.</p>
     <p style="margin:24px 0"><a href="${esc(link)}" style="background:#1d4ed8;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:600">Choisir un nouveau mot de passe</a></p>
     <p style="color:#64748b;font-size:13px">Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.</p>`
  );
}

export function gradesEmail(
  school: string,
  student: string,
  courses: { course: string; rows: { label: string; score: string; max: number }[]; total?: string }[],
  link: string
) {
  const blocks = courses
    .map(
      (c) => `<h2 style="font-size:16px;margin:20px 0 8px;color:#0b2a5b">${esc(c.course)}</h2>
      <table width="100%" cellpadding="8" cellspacing="0" style="border-collapse:collapse;font-size:14px">
        ${c.rows
          .map(
            (r) => `<tr style="border-bottom:1px solid #e2e8f0"><td>${esc(r.label)}</td>
            <td align="right" style="font-weight:600">${esc(r.score)} <span style="color:#64748b;font-weight:400">/ ${r.max}</span></td></tr>`
          )
          .join("")}
        ${c.total ? `<tr><td style="font-weight:600">Total</td><td align="right" style="font-weight:700;color:#15803d">${esc(c.total)}</td></tr>` : ""}
      </table>`
    )
    .join("");
  return layout(
    school,
    "Vos cotes",
    `<p>Bonjour ${esc(student)},</p><p>Voici le relevé de vos cotes :</p>${blocks}
     <p style="margin:24px 0"><a href="${esc(link)}" style="color:#1d4ed8">Consulter sur la plateforme →</a></p>`
  );
}

/** Exécute des tâches avec une concurrence limitée (ex. 5 e-mails à la fois). */
export async function runPool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  });
  await Promise.all(workers);
}
