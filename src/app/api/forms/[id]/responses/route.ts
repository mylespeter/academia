import { route } from "@/lib/api";
import { sql } from "@/lib/db";
import { assertEditable } from "@/lib/forms";
import { signedUrl } from "@/lib/storage";

type Field = { id: string; type: string; label: string; options: { id: string; label: string }[] };

/** Réponses d'un formulaire (l'export Excel est généré dans le navigateur). */
export const GET = route(async (_req, { params, user }) => {
  const f = await assertEditable(user, params.id);
  const fields = (await sql`select id, type, label, options from form_fields where form_id = ${params.id} order by position`) as unknown as Field[];
  const rows = await sql`
    select r.id, r.answers, r.submitted_at, r.updated_at, r.user_id,
           u.full_name, u.matricule, u.email, u.promotion, u.role
    from form_responses r left join users u on u.id = r.user_id
    where r.form_id = ${params.id} order by r.submitted_at desc`;
  const responses = rows.map((r) =>
    f.is_anonymous ? { ...r, user_id: null, full_name: "Anonyme", matricule: null, email: null, promotion: null } : r
  );

  // URLs signées pour les fichiers joints
  const fileFields = fields.filter((x) => x.type === "file").map((x) => x.id);
  if (fileFields.length) {
    for (const r of responses) {
      const ans = r.answers as Record<string, { path?: string; url?: string }>;
      for (const fid of fileFields) if (ans[fid]?.path) ans[fid].url = await signedUrl(ans[fid].path!, 3600).catch(() => undefined);
    }
  }
  return { form: f, fields, responses };
}, ["teacher"]);
