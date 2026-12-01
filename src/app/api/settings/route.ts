import { z } from "zod";
import { route, body } from "@/lib/api";
import { forgetSetting, sql, logActivity } from "@/lib/db";
import { emailEnabled } from "@/lib/email";
import { storageEnabled } from "@/lib/storage";
import { emit } from "@/lib/realtime-server";

export const GET = route(async () => {
  const rows = await sql`select key, value from settings`;
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    ...s,
    status: {
      email: emailEnabled(),
      storage: storageEnabled(),
      realtime: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY),
      auth_secret: Boolean(process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 32),
      app_url: process.env.APP_URL || null,
    },
  };
}, ["admin"]);

export const PATCH = route(async (req, { user }) => {
  const d = await body(
    req,
    z.object({
      school: z
        .object({
          name: z.string().max(120),
          short_name: z.string().max(40).optional(),
          academic_year: z.string().max(20),
          email_domain: z.string().max(200),
          pass_mark: z.number().min(0).max(100),
          grade_scale: z.number().positive().max(1000),
        })
        .partial()
        .optional(),
      security: z
        .object({
          default_password: z.string().min(1).max(100),
          max_failed_logins: z.number().int().min(3).max(50),
          lock_minutes: z.number().int().min(1).max(1440),
        })
        .partial()
        .optional(),
    })
  );
  for (const [key, value] of Object.entries(d)) {
    if (!value) continue;
    await sql`
      insert into settings (key, value) values (${key}, ${sql.json(value as never)})
      on conflict (key) do update set value = settings.value || excluded.value, updated_at = now()`;
      forgetSetting(key);
  }
  await logActivity(user.id, "settings_update", "settings");
  await emit({ scope: "settings" });
  return { ok: true };
}, ["admin"]);
