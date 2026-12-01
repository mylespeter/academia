import "server-only";
import { after } from "next/server";
import { sql } from "./db";

/**
 * Notifications push (Web Push, clés VAPID).
 * Variables d'environnement (les mêmes que dans le projet FPI) :
 *   NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (ex. mailto:vous@exemple.com)
 * Sans ces variables, rien n'est envoyé (les notifications dans l'app continuent de marcher).
 */
export const pushEnabled = () => Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

type WebPush = typeof import("web-push");
let wp: Promise<WebPush | null> | null = null;
function webpush() {
  if (!pushEnabled()) return Promise.resolve(null);
  if (!wp)
    wp = import("web-push")
      .then((m) => {
        const w = ((m as unknown as { default?: WebPush }).default ?? m) as WebPush;
        const subject = process.env.VAPID_SUBJECT || "mailto:admin@academia.local";
        w.setVapidDetails(subject.startsWith("mailto:") || subject.startsWith("http") ? subject : `mailto:${subject}`, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
        return w;
      })
      .catch((e) => {
        console.warn("[push] web-push indisponible :", e?.message || e);
        return null;
      });
  return wp;
}

export type PushPayload = { title: string; body?: string | null; url?: string | null; tag?: string };

/** Envoie une notification push à tous les appareils abonnés des utilisateurs donnés. */
export async function sendPush(userIds: string[], p: PushPayload) {
  const ids = Array.from(new Set(userIds.filter(Boolean)));
  if (!ids.length || !pushEnabled()) return;
  const w = await webpush();
  if (!w) return;
  const subs = await sql`select id, endpoint, p256dh, auth from push_subscriptions where user_id in ${sql(ids)}`;
  if (!subs.length) return;
  const body = JSON.stringify({ title: p.title, body: p.body ?? "", url: p.url || "/", tag: p.tag });
  const gone: string[] = [];
  const ok: string[] = [];
  // Par lots de 50 envois simultanés
  for (let i = 0; i < subs.length; i += 50) {
    await Promise.all(
      subs.slice(i, i + 50).map((s) =>
        w
          .sendNotification({ endpoint: s.endpoint as string, keys: { p256dh: s.p256dh as string, auth: s.auth as string } }, body, { TTL: 60 * 60 * 24, urgency: "normal" })
          .then(() => ok.push(s.id as string))
          .catch((e: { statusCode?: number }) => {
            // Abonnement expiré ou révoqué : on le supprime
            if (e?.statusCode === 404 || e?.statusCode === 410) gone.push(s.id as string);
          })
      )
    );
  }
  if (gone.length) await sql`delete from push_subscriptions where id in ${sql(gone)}`;
  if (ok.length) await sql`update push_subscriptions set last_used_at = now() where id in ${sql(ok)}`;
}

/**
 * Envoi en arrière-plan, après la réponse au navigateur (ne ralentit pas l'action de l'utilisateur).
 * Hors requête (script), l'envoi est simplement lancé.
 */
export function pushLater(userIds: string[], p: PushPayload) {
  if (!pushEnabled() || !userIds.length) return;
  const run = () => sendPush(userIds, p).catch((e) => console.warn("[push]", e?.message || e));
  try {
    after(run);
  } catch {
    void run();
  }
}
