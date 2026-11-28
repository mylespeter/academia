import { z } from "zod";
import ExcelJS from "exceljs";
import { route, body, assertCourse } from "@/lib/api";
import { getSetting } from "@/lib/db";
import { courseSheet } from "@/lib/grades";
import { xlsxResponse } from "@/lib/excel";

/** Génère la fiche de cotation officielle (.xlsx) d'un cours. */
export const POST = route(async (req, { user }) => {
  const d = await body(
    req,
    z.object({
      course_id: z.string().uuid(),
      assessment_ids: z.array(z.string().max(60)).optional(),
      student_ids: z.array(z.string().uuid()).optional(),
      empty_as: z.enum(["blank", "zero", "dash"]).default("blank"),
      include_total: z.boolean().default(true),
      include_weighted: z.boolean().default(true),
      include_mention: z.boolean().default(true),
      split_names: z.boolean().default(true),
    })
  );
  await assertCourse(user, d.course_id);
  const sheet = await courseSheet(d.course_id);
  const school = await getSetting<{ name?: string; academic_year?: string; pass_mark?: number }>("school");
  const pass = school.pass_mark ?? 50;
  const scale = sheet.scale;

  // Colonnes choisies dans la fenêtre d'export, sinon celles cochées « dans la fiche »
  const assessments = d.assessment_ids?.length ? sheet.assessments.filter((a) => d.assessment_ids!.includes(a.id)) : sheet.assessments.filter((a) => a.include_in_sheet);
  const students = d.student_ids?.length ? sheet.students.filter((s) => d.student_ids!.includes(s.id)) : sheet.students;
  const g = new Map(sheet.grades.map((x) => [`${x.assessment_id}:${x.student_id}`, x]));

  const wb = new ExcelJS.Workbook();
  wb.creator = school.name || "Academia";
  const ws = wb.addWorksheet("Fiche de cotation", { pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });

  const nameCols = d.split_names ? ["Nom", "Postnom", "Prénom"] : ["Noms"];
  const fixed = ["N°", "Matricule", ...nameCols];
  const extra: string[] = [];
  const maxSum = assessments.reduce((s, a) => s + Number(a.max_score), 0);
  if (d.include_total) extra.push(`Total /${maxSum}`, "%");
  if (d.include_weighted) extra.push(`Note /${scale}`);
  if (d.include_mention) extra.push("Mention");
  const totalCols = fixed.length + assessments.length + extra.length;

  const navy = "FF0B2A5B";
  const title = (r: number, text: string, size = 12, bold = true) => {
    ws.mergeCells(r, 1, r, totalCols);
    const c = ws.getCell(r, 1);
    c.value = text;
    c.font = { bold, size, color: { argb: navy } };
    c.alignment = { horizontal: "center" };
  };
  title(1, (school.name || "Academia").toUpperCase(), 14);
  title(2, "FICHE DE COTATION", 13);
  title(3, `${sheet.course.code} — ${sheet.course.name}`, 11);
  title(
    4,
    [
      `Année académique : ${sheet.course.academic_year || school.academic_year || "—"}`,
      sheet.course.semester ? `Semestre : ${sheet.course.semester}` : null,
      sheet.course.promotion ? `Promotion : ${sheet.course.promotion}` : null,
      `Enseignant(s) : ${sheet.teachers.map((t) => `${t.title ? t.title + " " : ""}${t.name}`).join(", ") || "—"}`,
    ]
      .filter(Boolean)
      .join("   •   "),
    10,
    false
  );

  const headerRow = 6;
  const headers = [...fixed, ...assessments.map((a) => `${a.short}\n/${Number(a.max_score)}`), ...extra];
  ws.getRow(headerRow).values = headers;
  ws.getRow(headerRow).height = 34;
  ws.getRow(headerRow).eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: navy } };
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  });
  // Légende des évaluations
  ws.mergeCells(5, 1, 5, totalCols);
  ws.getCell(5, 1).value = assessments
    .map((a) => `${a.short} = ${a.label}${a.kind === "exam" ? " (test en ligne)" : ""} (/${Number(a.max_score)}, coef. ${Number(a.weight)})`)
    .join("  |  ");
  ws.getCell(5, 1).font = { size: 8, italic: true, color: { argb: "FF64748B" } };
  ws.getCell(5, 1).alignment = { wrapText: true };
  ws.getRow(5).height = Math.min(60, 14 * Math.ceil(assessments.length / 4) || 14);

  const colSums = assessments.map(() => ({ sum: 0, n: 0 }));
  students.forEach((s, i) => {
    const names = d.split_names ? [s.last_name, s.middle_name, s.first_name] : [s.full_name];
    let total = 0;
    let wSum = 0;
    let wTot = 0;
    const cells = assessments.map((a, j) => {
      const x = g.get(`${a.id}:${s.id}`);
      const w = Number(a.weight) || 0;
      wTot += w;
      if (x?.is_absent) return "ABS";
      if (x?.score === null || x?.score === undefined) return d.empty_as === "zero" ? 0 : d.empty_as === "dash" ? "-" : null;
      const v = Number(x.score);
      total += v;
      wSum += (v / Number(a.max_score)) * w;
      colSums[j].sum += v;
      colSums[j].n++;
      return v;
    });
    const p = maxSum ? (total / maxSum) * 100 : 0;
    const onScale = wTot ? (wSum / wTot) * scale : 0;
    const ext: (string | number)[] = [];
    if (d.include_total) ext.push(round(total), round(p, 1));
    if (d.include_weighted) ext.push(round(onScale));
    if (d.include_mention) ext.push(mention(d.include_weighted ? (onScale / scale) * 100 : p, pass));
    const row = ws.addRow([i + 1, s.matricule || "", ...names, ...cells, ...ext]);
    row.eachCell((c, col) => {
      c.border = { top: { style: "thin", color: { argb: "FFE2E8F0" } }, bottom: { style: "thin", color: { argb: "FFE2E8F0" } }, left: { style: "thin", color: { argb: "FFE2E8F0" } }, right: { style: "thin", color: { argb: "FFE2E8F0" } } };
      if (col > fixed.length) c.alignment = { horizontal: "center" };
      if (i % 2) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
    });
    if (d.include_mention) {
      const mc = row.getCell(totalCols);
      const pass50 = (d.include_weighted ? (onScale / scale) * 100 : p) >= pass;
      mc.font = { bold: true, color: { argb: pass50 ? "FF047857" : "FFDC2626" } };
    }
  });

  // Ligne des moyennes
  const avg = ws.addRow(["", "", ...(d.split_names ? ["Moyenne", "", ""] : ["Moyenne"]), ...colSums.map((c) => (c.n ? round(c.sum / c.n) : "")), ...extra.map(() => "")]);
  avg.font = { bold: true, color: { argb: navy } };
  avg.eachCell((c, col) => col > fixed.length && (c.alignment = { horizontal: "center" }));

  ws.addRow([]);
  const sig = ws.addRow([`Édité le ${new Date().toLocaleDateString("fr-FR")}`]);
  sig.font = { size: 9, color: { argb: "FF64748B" } };
  const sg = ws.addRow(["Signature de l'enseignant : ______________________"]);
  sg.font = { size: 10 };

  // Largeurs
  ws.getColumn(1).width = 5;
  ws.getColumn(2).width = 14;
  nameCols.forEach((_, i) => (ws.getColumn(3 + i).width = d.split_names ? 16 : 32));
  for (let i = 0; i < assessments.length; i++) ws.getColumn(fixed.length + 1 + i).width = 9;
  for (let i = 0; i < extra.length; i++) ws.getColumn(fixed.length + assessments.length + 1 + i).width = 12;
  ws.views = [{ state: "frozen", ySplit: headerRow, xSplit: fixed.length }];

  const buf = await wb.xlsx.writeBuffer();
  return xlsxResponse(buf as ArrayBuffer, `fiche-cotation-${sheet.course.code}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}, ["teacher"]);

function round(n: number, d = 2) {
  const f = Math.pow(10, d);
  return Math.round(n * f) / f;
}
function mention(p: number, pass: number) {
  if (p >= 90) return "Excellent";
  if (p >= 80) return "Très bien";
  if (p >= 70) return "Bien";
  if (p >= 60) return "Assez bien";
  if (p >= pass) return "Passable";
  return "Échec";
}

/** Traitement potentiellement long : délai étendu (Vercel). */
export const maxDuration = 60;
