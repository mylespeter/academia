import { z } from "zod";
import { route, body, bad, forbidden } from "@/lib/api";
import { sql } from "@/lib/db";
import { emit } from "@/lib/realtime-server";
import { formWindow, isAudience, loadForm } from "@/lib/forms";

type FieldRow = { id: string; type: string; label: string; required: boolean; options: { id: string }[]; config: { min?: number; max?: number } };

function validate(field: FieldRow, v: unknown): string | null {
  const empty = v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length);
  if (empty) return field.required ? `« ${field.label} » est obligatoire` : null;
  const ids = new Set(field.options.map((o) => o.id));
  switch (field.type) {
    case "single":
    case "dropdown":
      return typeof v === "string" && ids.has(v) ? null : `Choix invalide pour « ${field.label} »`;
    case "multiple":
      return Array.isArray(v) && v.every((x) => ids.has(String(x))) ? null : `Choix invalide pour « ${field.label} »`;
    case "number":
    case "scale": {
      const n = Number(v);
      if (Number.isNaN(n)) return `« ${field.label} » doit être un nombre`;
      if (field.config?.min !== undefined && n < field.config.min) return `« ${field.label} » : minimum ${field.config.min}`;
      if (field.config?.max !== undefined && n > field.config.max) return `« ${field.label} » : maximum ${field.config.max}`;
      return null;
    }
    case "email":
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v)) ? null : `E-mail invalide pour « ${field.label} »`;
    case "date":
      return isNaN(+new Date(String(v))) ? `Date invalide pour « ${field.label} »` : null;
    case "file":
      return typeof v === "object" && v && "path" in (v as object) ? null : `Fichier invalide pour « ${field.label} »`;
    default:
      return String(v).length > 20000 ? `« ${field.label} » est trop long` : null;
  }
}

export const POST = route(async (req, { params, user }) => {
  const f = await loadForm(params.id);
  if (!(await isAudience(user, f))) throw forbidden("Ce formulaire ne vous est pas destiné");
  const w = formWindow(f);
  if (w === "upcoming") throw bad("Ce formulaire n'est pas encore ouvert");
  if (w !== "open") throw bad("Ce formulaire est fermé");
  const d = await body(req, z.object({ answers: z.record(z.any()), response_id: z.string().uuid().optional() }));
  const fields = (await sql`select id, type, label, required, options, config from form_fields where form_id = ${params.id}`) as unknown as FieldRow[];
  const clean: Record<string, unknown> = {};
  for (const field of fields) {
    const v = d.answers[field.id];
    const err = validate(field, v);
    if (err) throw bad(err);
    if (v !== undefined && v !== "") clean[field.id] = v;
  }
  const userId = f.is_anonymous ? null : user.id;
  const existing = await sql`select id from form_responses where form_id = ${params.id} and user_id = ${user.id} order by submitted_at desc`;

  if (d.response_id || (!f.allow_multiple && existing.length)) {
    if (!f.allow_edit) throw bad("Vous avez déjà répondu à ce formulaire");
    const target = d.response_id ?? existing[0]?.id;
    const r = await sql`update form_responses set answers = ${sql.json(clean as never)}, updated_at = now()
                        where id = ${target} and form_id = ${params.id} and user_id = ${user.id} returning id`;
    if (!r.length) throw bad("Réponse introuvable");
    await emit({ scope: "forms", ids: [params.id] });
    return { id: r[0].id, updated: true };
  }
  // Les réponses anonymes gardent un lien interne (user_id) uniquement pour empêcher les doublons ; masqué dans les rapports.
  const [r] = await sql`insert into form_responses (form_id, user_id, answers) values (${params.id}, ${userId ?? user.id}, ${sql.json(clean as never)}) returning id`;
  await emit({ scope: "forms", ids: [params.id] });
  return { id: r.id, updated: false };
});
