import { z } from "zod";
import { route, body, bad } from "@/lib/api";
import { sql, logActivity } from "@/lib/db";
import { APPS, appByKey } from "@/lib/apps";
import { emit } from "@/lib/realtime-server";

/** Matrice d'activation : applications × promotions (admin). */
export const GET = route(async () => {
  const promotions = await sql`
    select promotion, count(*)::int as students
    from users where role = 'student' and promotion is not null and promotion <> ''
    group by promotion order by promotion`;
  const access = await sql`select app_key, promotion, enabled, updated_at from app_access`;
  return { apps: APPS, promotions, access };
}, ["admin"]);

/** Active / désactive une application pour une ou plusieurs promotions. */
export const PUT = route(async (req, { user }) => {
  const d = await body(
    req,
    z.object({
      app_key: z.string().min(1).max(60),
      promotions: z.array(z.string().min(1).max(120)).min(1).max(500),
      enabled: z.boolean(),
    })
  );
  if (!appByKey(d.app_key)) throw bad("Application inconnue");
  const rows = d.promotions.map((p) => ({ app_key: d.app_key, promotion: p, enabled: d.enabled, updated_by: user.id }));
  await sql`
    insert into app_access ${sql(rows, "app_key", "promotion", "enabled", "updated_by")}
    on conflict (app_key, promotion) do update set enabled = excluded.enabled, updated_by = excluded.updated_by, updated_at = now()`;
  await logActivity(user.id, d.enabled ? "app_enable" : "app_disable", "app", d.app_key, { promotions: d.promotions });
  await emit({ scope: "apps", app_key: d.app_key, promotions: d.promotions });
  return { ok: true };
}, ["admin"]);
