import { z } from "zod";
import { route, body } from "@/lib/api";
import { forgetSetting, sql, logActivity } from "@/lib/db";
import { emit } from "@/lib/realtime-server";
import { getFeatureConfig } from "@/lib/features";
import { FEATURES } from "@/lib/features-shared";

/** Configuration des fonctionnalités + liste des enseignants (admin). */
export const GET = route(async () => {
  forgetSetting("features");
  const [config, teachers] = await Promise.all([
    getFeatureConfig(),
    sql`select id, full_name, email from users where role = 'teacher' order by full_name`,
  ]);
  return { config, features: FEATURES, teachers };
}, ["admin"]);

const keys = FEATURES.map((f) => f.key) as [string, ...string[]];
const flags = z.record(z.enum(keys), z.boolean());

export const PUT = route(async (req, { user }) => {
  const d = await body(
    req,
    z.object({
      teacher: flags,
      student: flags,
      allow: z.record(z.enum(keys), z.array(z.string().uuid()).max(500)),
    })
  );
  // On ne garde que les valeurs désactivées / non vides : la configuration reste petite
  const off = (m: Record<string, boolean>) => Object.fromEntries(Object.entries(m).filter(([, v]) => v === false));
  const allow = Object.fromEntries(Object.entries(d.allow).filter(([, v]) => v.length));
  const value = { teacher: off(d.teacher), student: off(d.student), allow };
  await sql`
    insert into settings (key, value) values ('features', ${sql.json(value as never)})
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
  forgetSetting("features");
  await logActivity(user.id, "features.update", "settings", "features", value);
  await emit({ scope: "settings" });
  return { ok: true };
}, ["admin"]);
