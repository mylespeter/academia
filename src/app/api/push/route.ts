import { z } from "zod";
import { route, body } from "@/lib/api";
import { sql } from "@/lib/db";
import { pushEnabled, sendPush } from "@/lib/push";

const subSchema = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({ p256dh: z.string().min(10).max(500), auth: z.string().min(4).max(200) }),
});

/** Notifications push : disponibles ? cet appareil est-il abonné ? */
export const GET = route(async (req, { user }) => {
  const endpoint = req.nextUrl.searchParams.get("endpoint");
  const [r] = endpoint
    ? await sql`select count(*)::int as n from push_subscriptions where user_id = ${user.id} and endpoint = ${endpoint}`
    : [{ n: 0 }];
  return { enabled: pushEnabled(), public_key: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null, subscribed: Number(r.n) > 0 };
});

/** Abonne cet appareil (ou le rattache à l'utilisateur connecté). Avec ?test=1 : envoie une notification d'essai. */
export const POST = route(async (req, { user }) => {
  const d = await body(req, subSchema);
  await sql`
    insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
    values (${user.id}, ${d.endpoint}, ${d.keys.p256dh}, ${d.keys.auth}, ${(req.headers.get("user-agent") || "").slice(0, 300)})
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent`;
  if (req.nextUrl.searchParams.get("test")) {
    await sendPush([user.id], { title: "Notifications activées ✓", body: "Vous recevrez ici vos nouvelles cotes, convocations et annonces.", url: "/notifications", tag: "push-test" });
  }
  return { ok: true };
});

/** Désabonne cet appareil. */
export const DELETE = route(async (req, { user }) => {
  const d = await body(req, z.object({ endpoint: z.string().max(2000) }));
  await sql`delete from push_subscriptions where endpoint = ${d.endpoint} and user_id = ${user.id}`;
  return { ok: true };
});
