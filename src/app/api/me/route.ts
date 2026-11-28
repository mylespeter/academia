import { z } from "zod";
import { route, body } from "@/lib/api";
import { sql } from "@/lib/db";
import { publicUrl } from "@/lib/storage";

export const GET = route(async (_req, { user }) => {
  const [u] = await sql`
    select id, username, matricule, email, first_name, middle_name, last_name, full_name, gender, phone, birth_date, address,
           role, title, promotion, department, avatar_path, bio, last_login_at, created_at
    from users where id = ${user.id}`;
  return { ...u, avatar_url: publicUrl(u.avatar_path) };
});

export const PATCH = route(async (req, { user }) => {
  const d = await body(
    req,
    z.object({
      phone: z.string().max(40).nullable().optional(),
      address: z.string().max(300).nullable().optional(),
      bio: z.string().max(1000).nullable().optional(),
      birth_date: z.string().nullable().optional(),
      gender: z.enum(["M", "F"]).nullable().optional(),
    })
  );
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d)) if (v !== undefined) patch[k] = v === "" ? null : v;
  if (Object.keys(patch).length) await sql`update users set ${sql(patch)} where id = ${user.id}`;
  return { ok: true };
});
