import { z } from "zod";
import { route, body } from "@/lib/api";
import { sql } from "@/lib/db";
import { emit } from "@/lib/realtime-server";

export const GET = route(async (req, { user }) => {
  const limit = Math.min(200, Number(req.nextUrl.searchParams.get("limit") || 100));
  const unreadFirst = req.nextUrl.searchParams.get("unread_first") === "1";
  return sql`select id, type, title, body, link, read_at, created_at from notifications
             where user_id = ${user.id}
             order by ${unreadFirst ? sql`(read_at is null) desc,` : sql``} created_at desc
             limit ${limit}`;
});

/** Marquer comme lu : { ids: [...] } ou { all: true } ; supprimer : { delete: [...] } */
export const POST = route(async (req, { user }) => {
  const d = await body(req, z.object({ ids: z.array(z.string().uuid()).optional(), all: z.boolean().optional(), delete: z.array(z.string().uuid()).optional() }));
  if (d.delete?.length) await sql`delete from notifications where user_id = ${user.id} and id in ${sql(d.delete)}`;
  if (d.all) await sql`update notifications set read_at = now() where user_id = ${user.id} and read_at is null`;
  else if (d.ids?.length) await sql`update notifications set read_at = now() where user_id = ${user.id} and id in ${sql(d.ids)} and read_at is null`;
  await emit({ scope: "notifications", user_ids: [user.id] });
  return { ok: true };
});
