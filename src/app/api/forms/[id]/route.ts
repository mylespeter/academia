import { route, body, forbidden, defined } from "@/lib/api";
import { sql, logActivity } from "@/lib/db";
import { emit } from "@/lib/realtime-server";
import { formSchema } from "@/lib/schemas";
import { assertEditable, canEditForm, formWindow, isAudience, loadForm } from "@/lib/forms";
import { notify, courseStudentIds } from "@/lib/notify";

export const GET = route(async (_req, { params, user }) => {
  const f = await loadForm(params.id);
  const editor = await canEditForm(user, f);
  if (!editor && !(await isAudience(user, f))) throw forbidden();
  const fields = await sql`select * from form_fields where form_id = ${params.id} order by position`;
  const mine = await sql`select id, answers, submitted_at, updated_at from form_responses where form_id = ${params.id} and user_id = ${user.id} order by submitted_at desc`;
  return { ...f, fields, my_responses: mine, window: formWindow(f), can_edit: editor };
});

export const PATCH = route(async (req, { params, user }) => {
  const f = await assertEditable(user, params.id);
  const d = defined(await body(req, formSchema.partial()));
  if (Object.keys(d).length) await sql`update forms set ${sql(d)} where id = ${params.id}`;
  if (d.status === "published" && f.status !== "published") {
    let targets: string[] = [];
    const aud = d.audience ?? f.audience;
    const course = d.course_id !== undefined ? d.course_id : f.course_id;
    if (course && (aud === "course" || aud === "students")) targets = await courseStudentIds(course);
    else if (aud === "students") targets = (await sql`select id from users where role = 'student' and is_active`).map((r) => r.id);
    else if (aud === "teachers") targets = (await sql`select id from users where role = 'teacher' and is_active`).map((r) => r.id);
    else if (aud === "all") targets = (await sql`select id from users where is_active and id <> ${user.id}`).map((r) => r.id);
    const closes = d.closes_at ?? f.closes_at;
    await notify(targets, {
      title: `Formulaire à remplir : ${d.title ?? f.title}`,
      body: closes ? `Avant le ${new Date(closes).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}` : undefined,
      link: `/forms/${params.id}`,
      type: "form",
    });
  }
  await logActivity(user.id, "form_update", "form", params.id);
  await emit({ scope: "forms", ids: [params.id] });
  return { ok: true };
}, ["teacher"]);

export const DELETE = route(async (_req, { params, user }) => {
  await assertEditable(user, params.id);
  await sql`delete from forms where id = ${params.id}`;
  await logActivity(user.id, "form_delete", "form", params.id);
  await emit({ scope: "forms", ids: [params.id] });
  return { ok: true };
}, ["teacher"]);
