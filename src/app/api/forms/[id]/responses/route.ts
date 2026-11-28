import ExcelJS from "exceljs";
import { route } from "@/lib/api";
import { sql } from "@/lib/db";
import { assertEditable } from "@/lib/forms";
import { xlsxResponse } from "@/lib/excel";
import { signedUrl } from "@/lib/storage";

type Field = { id: string; type: string; label: string; options: { id: string; label: string }[] };

function display(field: Field, v: unknown): string {
  if (v === null || v === undefined) return "";
  const lab = (id: unknown) => field.options.find((o) => o.id === id)?.label ?? String(id);
  if (["single", "dropdown"].includes(field.type)) return lab(v);
  if (field.type === "multiple" && Array.isArray(v)) return v.map(lab).join(", ");
  if (field.type === "file" && typeof v === "object") return (v as { name?: string }).name ?? "fichier";
  return String(v);
}

/** Réponses + export Excel (?format=xlsx). */
export const GET = route(async (req, { params, user }) => {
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

  if (req.nextUrl.searchParams.get("format") === "xlsx") {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Réponses");
    ws.addRow(["Date", "Nom", "Matricule", "E-mail", "Promotion", ...fields.map((x) => x.label)]);
    for (const r of responses)
      ws.addRow([new Date(r.submitted_at).toLocaleString("fr-FR"), r.full_name, r.matricule, r.email, r.promotion, ...fields.map((x) => display(x, (r.answers as Record<string, unknown>)[x.id]))]);
    ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B2A5B" } };
    ws.columns.forEach((c) => (c.width = 22));
    ws.views = [{ state: "frozen", ySplit: 1 }];
    const buf = await wb.xlsx.writeBuffer();
    return xlsxResponse(buf as ArrayBuffer, `reponses-${f.title.slice(0, 40)}.xlsx`);
  }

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
