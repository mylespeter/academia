import { z } from "zod";
import { route, body } from "@/lib/api";
import { sql } from "@/lib/db";
import { emit } from "@/lib/realtime-server";

export const GET = route(async () => {
  return sql`select gc.*, (select count(*)::int from assessments a where a.category_id = gc.id) as usage
             from grade_categories gc order by sort_order, name`;
});

export const POST = route(async (req) => {
  const d = await body(
    req,
    z.object({
      name: z.string().trim().min(2).max(60),
      code: z.string().trim().min(1).max(10),
      default_max: z.number().positive().max(10000).default(10),
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#2563eb"),
      sort_order: z.number().int().default(10),
    })
  );
  const [c] = await sql`insert into grade_categories ${sql(d)} returning id`;
  await emit({ scope: "settings" });
  return c;
}, ["admin"]);
