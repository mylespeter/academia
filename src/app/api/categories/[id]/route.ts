import { z } from "zod";
import { route, body, bad, defined } from "@/lib/api";
import { sql } from "@/lib/db";
import { emit } from "@/lib/realtime-server";

export const PATCH = route(async (req, { params }) => {
  const d = defined(
    await body(
      req,
      z.object({
        name: z.string().trim().min(2).max(60).optional(),
        code: z.string().trim().min(1).max(10).optional(),
        default_max: z.number().positive().max(10000).optional(),
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        sort_order: z.number().int().optional(),
      })
    )
  );
  if (Object.keys(d).length) await sql`update grade_categories set ${sql(d)} where id = ${params.id}`;
  await emit({ scope: "settings" });
  return { ok: true };
}, ["admin"]);

export const DELETE = route(async (_req, { params }) => {
  const [u] = await sql`select count(*)::int as c from assessments where category_id = ${params.id}`;
  if (u.c) throw bad(`Ce type est utilisé par ${u.c} évaluation(s) : impossible de le supprimer`);
  await sql`delete from grade_categories where id = ${params.id}`;
  await emit({ scope: "settings" });
  return { ok: true };
}, ["admin"]);
