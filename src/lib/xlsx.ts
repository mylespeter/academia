/**
 * Excel — logique commune au navigateur et au serveur.
 *
 * Toute la génération / lecture Excel se fait dans le NAVIGATEUR (aucun temps CPU
 * consommé sur Vercel, quota « Active CPU » de 4 h sur le plan Hobby).
 * ExcelJS est chargé à la demande (import dynamique) : il n'alourdit pas les pages.
 * Les mêmes fonctions restent utilisables côté serveur si besoin.
 */
import type ExcelJSNS from "exceljs";
import { computeRow, weightCategories, weightingActive, type WAssessment, type WeightRow } from "./weighting";

type ExcelJS = typeof ExcelJSNS;
export type Cell = string | number | null;

/** Charge ExcelJS à la demande. */
export async function loadExcelJS(): Promise<ExcelJS> {
  const mod = (await import("exceljs")) as unknown as { default?: ExcelJS } & ExcelJS;
  return (mod.default ?? mod) as ExcelJS;
}

const NAVY = "FF0B2A5B";

/* ─────────────────────────── Lecture ─────────────────────────── */

export const norm = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function cellValue(v: unknown): Cell {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return v;
  if (typeof v === "string") return v.trim() === "" ? null : v.trim();
  if (typeof v === "boolean") return v ? "oui" : "non";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("result" in o) return cellValue(o.result);
    if ("text" in o) return cellValue(o.text);
    if ("richText" in o) return (o.richText as { text: string }[]).map((r) => r.text).join("").trim() || null;
    if ("error" in o) return null;
  }
  return String(v);
}

const isNum = (s: string) => /^-?\d+([.,]\d+)?$/.test(s.trim());

function splitCsv(line: string, sep: string) {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else q = !q;
    } else if (c === sep && !q) {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
}

function dedupe(h: string[]) {
  const seen = new Map<string, number>();
  return h.map((x) => {
    const n = seen.get(x) ?? 0;
    seen.set(x, n + 1);
    return n ? `${x} (${n + 1})` : x;
  });
}

/**
 * Lit la première feuille d'un .xlsx ou d'un .csv.
 * Détecte la ligne d'en-tête (la plus proche des indices fournis parmi les 10 premières).
 */
export async function readSheetData(data: ArrayBuffer, fileName: string, mime = "", opts: { headerHints?: string[] } = {}) {
  const name = fileName.toLowerCase();
  let matrix: Cell[][] = [];

  if (name.endsWith(".csv") || mime === "text/csv") {
    const text = new TextDecoder("utf-8").decode(data).replace(/^﻿/, "");
    const first = text.split("\n")[0];
    const sep = (first.match(/;/g)?.length ?? 0) >= (first.match(/,/g)?.length ?? 0) ? ";" : ",";
    matrix = text
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .map((l) => splitCsv(l, sep).map((c) => (c.trim() === "" ? null : isNum(c) ? Number(c.replace(",", ".")) : c.trim())));
  } else {
    const X = await loadExcelJS();
    const wb = new X.Workbook();
    await wb.xlsx.load(data);
    const ws = wb.worksheets[0];
    if (!ws) throw new Error("Le fichier ne contient aucune feuille");
    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals: Cell[] = [];
      for (let c = 1; c <= ws.columnCount; c++) vals.push(cellValue(row.getCell(c).value));
      matrix.push(vals);
    });
  }
  matrix = matrix.filter((r) => r.some((c) => c !== null));
  if (!matrix.length) throw new Error("Le fichier est vide");

  const hints = (opts.headerHints || []).map(norm);
  let headerIdx = 0;
  let best = -1;
  matrix.slice(0, 10).forEach((r, i) => {
    const score = r.filter((c) => typeof c === "string" && hints.some((h) => norm(c).includes(h))).length * 10 + r.filter((c) => typeof c === "string").length;
    if (score > best) {
      best = score;
      headerIdx = i;
    }
  });
  const headers = dedupe(matrix[headerIdx].map((h, i) => (h === null ? `Colonne ${i + 1}` : String(h))));
  const rows = matrix.slice(headerIdx + 1).map((r) => {
    const o: Record<string, Cell> = {};
    headers.forEach((h, i) => (o[h] = r[i] ?? null));
    return o;
  });
  return { headers, rows };
}

/** Raccourci pour un fichier choisi par l'utilisateur. */
export async function readSheetFile(file: File, opts: { headerHints?: string[] } = {}) {
  if (file.size > 10 * 1024 * 1024) throw new Error("Fichier trop volumineux (max. 10 Mo)");
  return readSheetData(await file.arrayBuffer(), file.name, file.type, opts);
}

/** Associe automatiquement les colonnes du fichier aux champs attendus. */
export function autoMap(headers: string[], fields: Record<string, string[]>) {
  const map: Record<string, string | null> = {};
  const used = new Set<string>();
  for (const [field, aliases] of Object.entries(fields)) {
    const al = aliases.map(norm);
    const exact = headers.find((h) => !used.has(h) && al.includes(norm(h)));
    const partial = exact ?? headers.find((h) => !used.has(h) && al.some((a) => norm(h).startsWith(a) || norm(h).includes(` ${a}`)));
    map[field] = partial ?? null;
    if (partial) used.add(partial);
  }
  return map;
}

/* ─────────────────────────── Écriture ─────────────────────────── */

/** Trait fin et sombre : un tableau simple, quadrillé, lisible à l'impression. */
const LINE = { style: "thin" as const, color: { argb: "FF808080" } };
const BOX = { top: LINE, left: LINE, bottom: LINE, right: LINE };

/**
 * En-tête : texte en gras sur fond gris clair, SEULEMENT dans les cases du tableau
 * (colorer la ligne entière faisait une longue bande qui débordait du tableau).
 */
function styleHeader(row: ExcelJSNS.Row, height = 20, cols?: number) {
  const n = cols ?? row.cellCount;
  for (let i = 1; i <= n; i++) {
    const c = row.getCell(i);
    c.font = { bold: true };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };
    c.alignment = { vertical: "middle", wrapText: true };
  }
  row.height = height;
}

/** Quadrillage simple : un trait fin autour de chaque case du tableau, rien au-delà. */
export function gridLines(ws: ExcelJSNS.Worksheet, fromRow: number, toRow: number, cols: number) {
  for (let r = fromRow; r <= toRow; r++) {
    const row = ws.getRow(r);
    for (let c = 1; c <= cols; c++) row.getCell(c).border = BOX;
  }
}

/** Tableau simple (export des DataTables). */
export function buildTable(X: ExcelJS, d: { creator?: string; sheet?: string; headers: string[]; rows: Cell[][] }) {
  const wb = new X.Workbook();
  wb.creator = d.creator || "Academia";
  const ws = wb.addWorksheet((d.sheet || "Export").replace(/[\\/?*[\]:]/g, "-").slice(0, 31));
  ws.addRow(d.headers);
  d.rows.forEach((r) => ws.addRow(r));
  styleHeader(ws.getRow(1), 20, d.headers.length);
  gridLines(ws, 1, d.rows.length + 1, d.headers.length);
  ws.columns.forEach((col, i) => {
    const max = Math.max(d.headers[i]?.length ?? 8, ...d.rows.slice(0, 500).map((r) => String(r[i] ?? "").length));
    col.width = Math.min(50, Math.max(10, max + 2));
  });
  return wb;
}

/** Modèle d'import des comptes. */
export function buildUserTemplate(X: ExcelJS) {
  const wb = new X.Workbook();
  const ws = wb.addWorksheet("Comptes");
  ws.columns = [
    { header: "Matricule", key: "matricule", width: 14 },
    { header: "Nom", key: "nom", width: 18 },
    { header: "Postnom", key: "postnom", width: 18 },
    { header: "Prénom", key: "prenom", width: 18 },
    { header: "Email", key: "email", width: 30 },
    { header: "Nom d'utilisateur", key: "username", width: 18 },
    { header: "Rôle", key: "role", width: 12 },
    { header: "Promotion", key: "promotion", width: 14 },
    { header: "Département", key: "dep", width: 18 },
    { header: "Sexe", key: "sexe", width: 8 },
    { header: "Téléphone", key: "tel", width: 16 },
  ];
  ws.addRow(["2024-001", "Kabila", "Mutombo", "Jean", "j.kabila@ecole.cd", "", "etudiant", "L1 Info", "Informatique", "M", "+243 000 000 000"]);
  ws.addRow(["2024-002", "Ngalula", "Tshibola", "Grâce", "g.ngalula@ecole.cd", "", "etudiant", "L1 Info", "Informatique", "F", ""]);
  styleHeader(ws.getRow(1), 20, 11);
  gridLines(ws, 1, 3, 11);
  return wb;
}

/* ───── Réponses d'un formulaire ───── */

export type FormFieldLite = { id: string; type: string; label: string; options: { id: string; label: string }[] };

/** Valeur lisible d'une réponse. */
export function displayAnswer(field: FormFieldLite, v: unknown): string {
  if (v === null || v === undefined) return "";
  const lab = (id: unknown) => field.options?.find((o) => o.id === id)?.label ?? String(id);
  if (["single", "dropdown"].includes(field.type)) return lab(v);
  if (field.type === "multiple" && Array.isArray(v)) return v.map(lab).join(", ");
  if (field.type === "file" && typeof v === "object") return (v as { name?: string }).name ?? "fichier";
  return String(v);
}

export function buildFormResponses(
  X: ExcelJS,
  d: {
    fields: FormFieldLite[];
    responses: { submitted_at: string; full_name: string | null; matricule: string | null; email: string | null; promotion: string | null; answers: Record<string, unknown> }[];
  }
) {
  const wb = new X.Workbook();
  const ws = wb.addWorksheet("Réponses");
  ws.addRow(["Date", "Nom", "Matricule", "E-mail", "Promotion", ...d.fields.map((x) => x.label)]);
  for (const r of d.responses)
    ws.addRow([
      new Date(r.submitted_at).toLocaleString("fr-FR"),
      r.full_name,
      r.matricule,
      r.email,
      r.promotion,
      ...d.fields.map((x) => displayAnswer(x, (r.answers || {})[x.id])),
    ]);
  const cols = 5 + d.fields.length;
  styleHeader(ws.getRow(1), 20, cols);
  gridLines(ws, 1, d.responses.length + 1, cols);
  ws.columns.forEach((c) => (c.width = 22));
  return wb;
}

/* ───── Fiche de cotation officielle ───── */

export type GradeSheetInput = {
  course: { code: string; name: string; academic_year: string | null; semester: string | null; promotion: string | null };
  assessments: {
    id: string;
    kind?: string;
    short: string;
    label: string;
    max_score: number;
    weight: number;
    include_in_sheet?: boolean;
    category_id?: string | null;
    category_name?: string;
    category_color?: string;
    grouping_id?: string | null;
  }[];
  /** Cases de cote (affichées en colonnes séparées) et pondération par type. */
  criteria?: { id: string; assessment_id: string; label: string; max_score: number }[];
  parts?: { criterion_id: string; assessment_id: string; student_id: string; score: number }[];
  weights?: WeightRow[];
  students: { id: string; matricule: string | null; first_name: string; middle_name: string | null; last_name: string; full_name: string }[];
  grades: { assessment_id: string; student_id: string; score: number | null; is_absent: boolean }[];
  teachers: { name: string; title: string | null }[];
  scale: number;
  school?: { name?: string | null; academic_year?: string | null; pass_mark?: number | null };
};
export type GradeSheetOptions = {
  assessment_ids?: string[];
  student_ids?: string[];
  empty_as: "blank" | "zero" | "dash";
  include_total: boolean;
  include_weighted: boolean;
  include_mention: boolean;
  split_names: boolean;
};

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
function mention(p: number, pass: number) {
  if (p >= 90) return "Excellent";
  if (p >= 80) return "Très bien";
  if (p >= 70) return "Bien";
  if (p >= 60) return "Assez bien";
  if (p >= pass) return "Passable";
  return "Échec";
}

export function buildGradeSheet(X: ExcelJS, sheet: GradeSheetInput, d: GradeSheetOptions) {
  const school = sheet.school || {};
  const pass = school.pass_mark ?? 50;
  const scale = sheet.scale || 10;
  const assessments = d.assessment_ids?.length ? sheet.assessments.filter((a) => d.assessment_ids!.includes(a.id)) : sheet.assessments.filter((a) => a.include_in_sheet !== false);
  const students = d.student_ids?.length ? sheet.students.filter((s) => d.student_ids!.includes(s.id)) : sheet.students;
  const g = new Map(sheet.grades.map((x) => [`${x.assessment_id}:${x.student_id}`, x]));
  const parts = new Map((sheet.parts ?? []).map((p) => [`${p.criterion_id}:${p.student_id}`, Number(p.score)]));
  const weights = sheet.weights ?? [];
  const weighted = weightingActive(weights);
  const wa: WAssessment[] = assessments.map((a) => ({
    id: a.id,
    kind: a.kind,
    max_score: Number(a.max_score),
    weight: Number(a.weight),
    category_id: a.category_id ?? null,
    category_name: a.category_name ?? "",
    category_color: a.category_color ?? "",
  }));
  const cats = weighted ? weightCategories(wa, weights).filter((c) => c.percent > 0) : [];

  // Colonnes de cotes : cases séparées (Question 1, Question 2…) puis le total de l'évaluation
  type Col = { kind: "case"; a: (typeof assessments)[number]; c: { id: string; label: string; max_score: number } } | { kind: "total"; a: (typeof assessments)[number]; multi: boolean };
  const cols: Col[] = assessments.flatMap((a): Col[] => {
    const crit = (sheet.criteria ?? []).filter((c) => c.assessment_id === a.id);
    return crit.length >= 2 ? [...crit.map((c) => ({ kind: "case" as const, a, c })), { kind: "total" as const, a, multi: true }] : [{ kind: "total" as const, a, multi: false }];
  });

  const wb = new X.Workbook();
  wb.creator = school.name || "Academia";
  const ws = wb.addWorksheet("Fiche de cotation", { pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });

  const nameCols = d.split_names ? ["Nom", "Postnom", "Prénom"] : ["Noms"];
  const fixed = ["N°", "Matricule", ...nameCols];
  const extra: string[] = [];
  const maxSum = assessments.reduce((s, a) => s + Number(a.max_score), 0);
  if (weighted) {
    // Pondération : la part de chaque type, puis le total /100
    cats.forEach((c) => extra.push(`${c.name}\n/${c.percent}`));
    if (d.include_total) extra.push("Total\n/100");
  } else if (d.include_total) extra.push(`Total /${maxSum}`, "%");
  if (d.include_weighted) extra.push(`Note /${scale}`);
  if (d.include_mention) extra.push("Mention");
  const totalCols = fixed.length + cols.length + extra.length;

  const title = (r: number, text: string, size = 12, bold = true) => {
    ws.mergeCells(r, 1, r, totalCols);
    const c = ws.getCell(r, 1);
    c.value = text;
    c.font = { bold, size, color: { argb: NAVY } };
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
  ws.getRow(headerRow).values = [
    ...fixed,
    ...cols.map((c) => (c.kind === "case" ? `${c.a.short}\n${c.c.label}\n/${Number(c.c.max_score)}` : c.multi ? `${c.a.short}\nTotal\n/${Number(c.a.max_score)}` : `${c.a.short}\n/${Number(c.a.max_score)}`)),
    ...extra,
  ];
  ws.getRow(headerRow).height = cols.some((c) => c.kind === "case" || c.multi) || extra.some((e) => e.includes("\n")) ? 46 : 34;
  for (let i = 1; i <= totalCols; i++) {
    const c = ws.getRow(headerRow).getCell(i);
    c.font = { bold: true, size: 10 };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  }
  ws.mergeCells(5, 1, 5, totalCols);
  const legend = assessments.map((a) => `${a.short} = ${a.label}${a.kind === "exam" ? " (test en ligne)" : a.grouping_id ? " (groupe)" : ""} (/${Number(a.max_score)}${weighted ? "" : `, coef. ${Number(a.weight)}`})`);
  if (weighted) legend.push(`Pondération : ${cats.map((c) => `${c.name} ${c.percent} %`).join(", ")}`);
  ws.getCell(5, 1).value = legend.join("  |  ");
  ws.getCell(5, 1).font = { size: 8, italic: true, color: { argb: "FF64748B" } };
  ws.getCell(5, 1).alignment = { wrapText: true };
  ws.getRow(5).height = Math.min(70, 14 * Math.ceil(legend.length / 4) || 14);

  const colSums = cols.map(() => ({ sum: 0, n: 0 }));
  const empty = () => (d.empty_as === "zero" ? 0 : d.empty_as === "dash" ? "-" : null);
  students.forEach((s, i) => {
    const names = d.split_names ? [s.last_name, s.middle_name || "", s.first_name] : [s.full_name];
    const cells = cols.map((col, j) => {
      const x = g.get(`${col.a.id}:${s.id}`);
      if (x?.is_absent) return "ABS";
      let v: number | null;
      if (col.kind === "case") {
        const pv = parts.get(`${col.c.id}:${s.id}`);
        v = pv === undefined ? null : pv;
      } else v = x?.score === null || x?.score === undefined ? null : Number(x.score);
      if (v === null) return empty();
      colSums[j].sum += v;
      colSums[j].n++;
      return v;
    });
    const r = computeRow(wa, (id) => {
      const x = g.get(`${id}:${s.id}`);
      return x ? { score: x.score === null ? null : Number(x.score), is_absent: x.is_absent } : undefined;
    }, weights, scale);
    const p = r.pct ?? 0;
    const onScale = r.onScale ?? 0;
    const ext: (string | number)[] = [];
    if (weighted) {
      cats.forEach((c) => ext.push(round(r.byCat[c.key]?.points ?? 0)));
      if (d.include_total) ext.push(round(p));
    } else if (d.include_total) ext.push(round(r.total), round(p, 1));
    if (d.include_weighted) ext.push(round(onScale));
    if (d.include_mention) ext.push(mention(d.include_weighted ? (onScale / scale) * 100 : p, pass));
    const row = ws.addRow([i + 1, s.matricule || "", ...names, ...cells, ...ext]);
    for (let col = fixed.length + 1; col <= totalCols; col++) row.getCell(col).alignment = { horizontal: "center" };
    if (d.include_mention) {
      const ok = (d.include_weighted ? (onScale / scale) * 100 : p) >= pass;
      row.getCell(totalCols).font = { bold: true, color: { argb: ok ? "FF047857" : "FFDC2626" } };
    }
  });

  const avg = ws.addRow(["", "", ...(d.split_names ? ["Moyenne", "", ""] : ["Moyenne"]), ...colSums.map((c) => (c.n ? round(c.sum / c.n) : "")), ...extra.map(() => "")]);
  avg.font = { bold: true };
  for (let col = fixed.length + 1; col <= totalCols; col++) avg.getCell(col).alignment = { horizontal: "center" };
  // Quadrillage : de l'en-tête à la ligne « Moyenne », et rien d'autre
  gridLines(ws, headerRow, avg.number, totalCols);

  ws.addRow([]);
  ws.addRow([`Édité le ${new Date().toLocaleDateString("fr-FR")}`]).font = { size: 9, color: { argb: "FF64748B" } };
  ws.addRow(["Signature de l'enseignant : ______________________"]).font = { size: 10 };

  ws.getColumn(1).width = 5;
  ws.getColumn(2).width = 14;
  nameCols.forEach((_, i) => (ws.getColumn(3 + i).width = d.split_names ? 16 : 32));
  cols.forEach((c, i) => (ws.getColumn(fixed.length + 1 + i).width = c.kind === "case" ? 11 : 9));
  for (let i = 0; i < extra.length; i++) ws.getColumn(fixed.length + cols.length + 1 + i).width = 12;
  return wb;
}

/* ─────────────────────────── Navigateur ─────────────────────────── */

/** Génère le fichier dans le navigateur et le télécharge. */
export async function downloadWorkbook(wb: ExcelJSNS.Workbook, filename: string) {
  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** Télécharge le modèle d'import des comptes (généré dans le navigateur). */
export async function downloadUserTemplate() {
  const X = await loadExcelJS();
  await downloadWorkbook(buildUserTemplate(X), "modele-import-comptes.xlsx");
}
