import "server-only";
import ExcelJS from "exceljs";

export type Cell = string | number | null;

function cellValue(v: ExcelJS.CellValue): Cell {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return v;
  if (typeof v === "string") return v.trim() === "" ? null : v.trim();
  if (typeof v === "boolean") return v ? "oui" : "non";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as unknown as Record<string, unknown>;
    if ("result" in o) return cellValue(o.result as ExcelJS.CellValue);
    if ("text" in o) return cellValue(o.text as ExcelJS.CellValue);
    if ("richText" in o) return (o.richText as { text: string }[]).map((r) => r.text).join("").trim() || null;
    if ("error" in o) return null;
  }
  return String(v);
}

/** Lit la première feuille d'un fichier .xlsx ou .csv. Détecte la ligne d'en-tête automatiquement. */
export async function readSheet(file: File, opts: { headerHints?: string[] } = {}) {
  const buf = Buffer.from(await file.arrayBuffer());
  const wb = new ExcelJS.Workbook();
  const name = file.name.toLowerCase();
  let matrix: Cell[][] = [];

  if (name.endsWith(".csv") || file.type === "text/csv") {
    const text = buf.toString("utf8").replace(/^﻿/, "");
    const sep = (text.split("\n")[0].match(/;/g)?.length ?? 0) >= (text.split("\n")[0].match(/,/g)?.length ?? 0) ? ";" : ",";
    matrix = text
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .map((l) => splitCsv(l, sep).map((c) => (c.trim() === "" ? null : isNum(c) ? Number(c.replace(",", ".")) : c.trim())));
  } else {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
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

  // Ligne d'en-tête : la première ligne contenant le plus d'indices connus (parmi les 10 premières)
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
  const raw = matrix[headerIdx].map((h, i) => (h === null ? `Colonne ${i + 1}` : String(h)));
  const headers = dedupe(raw);
  const rows = matrix.slice(headerIdx + 1).map((r) => {
    const o: Record<string, Cell> = {};
    headers.forEach((h, i) => (o[h] = r[i] ?? null));
    return o;
  });
  return { headers, rows };
}

export const norm = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function dedupe(h: string[]) {
  const seen = new Map<string, number>();
  return h.map((x) => {
    const n = seen.get(x) ?? 0;
    seen.set(x, n + 1);
    return n ? `${x} (${n + 1})` : x;
  });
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

export function xlsxResponse(buf: ArrayBuffer | Buffer, filename: string) {
  return new Response(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename.replace(/[^\w.-]+/g, "_")}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    },
  });
}
