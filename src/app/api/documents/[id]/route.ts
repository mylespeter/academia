import { z } from "zod";
import { route, body, forbidden, notFound, canManageCourse, defined } from "@/lib/api";
import { sql, logActivity } from "@/lib/db";
import { emit } from "@/lib/realtime-server";
import { BUCKET_PRIVATE, removeFiles } from "@/lib/storage";
import type { SessionUser } from "@/lib/auth";

async function editable(id: string, user: SessionUser) {
  const [d] = await sql`
    select d.*, coalesce(d.course_id, (select course_id from exams where id = d.exam_id)) as eff_course
    from documents d where d.id = ${id}`;
  if (!d) throw notFound("Document introuvable");
  const ok = user.role === "admin" || d.owner_id === user.id || (d.eff_course && (await canManageCourse(user, d.eff_course)));
  if (!ok) throw forbidden();
  return d;
}

export const PATCH = route(async (req, { params, user }) => {
  const d = await editable(params.id, user);
  const patch = defined(
    await body(
      req,
      z.object({
        title: z.string().trim().min(1).max(200).optional(),
        description: z.string().max(2000).nullable().optional(),
        visibility: z.enum(["public", "course", "staff", "private"]).optional(),
      })
    )
  );
  if (patch.visibility === "public" && user.role !== "admin") delete patch.visibility;
  if (Object.keys(patch).length) await sql`update documents set ${sql(patch)} where id = ${params.id}`;
  await emit({ scope: "documents", ids: [params.id], course_id: d.eff_course });
  return { ok: true };
});

export const DELETE = route(async (_req, { params, user }) => {
  const d = await editable(params.id, user);
  await sql`delete from documents where id = ${params.id}`;
  await removeFiles(BUCKET_PRIVATE, [d.file_path]).catch(() => {});
  await logActivity(user.id, "document_delete", "document", params.id);
  await emit({ scope: "documents", ids: [params.id], course_id: d.eff_course });
  return { ok: true };
});
