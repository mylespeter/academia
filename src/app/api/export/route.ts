import { z } from "zod";
import ExcelJS from "exceljs";
import { route, body } from "@/lib/api";
import { getSetting } from "@/lib/db";

/** Export Excel générique utilisé par toutes les DataTables. */
export const POST = route(async (req) => {
  const d = await body(
    req,
    z.object({
      filename: z.string().max(120),
      sheet: z.string().max(60).optional(),
      headers: z.array(z.string()).max(200),
      rows: z.array(z.array(z.union([z.string(), z.number(), z.null()]))).max(50000),
    })
  );
  const school = await getSetting<{ name?: string }>("school");
  const wb = new ExcelJS.Workbook();
  wb.creator = school.name || "Academia";
  const ws = wb.addWorksheet((d.sheet || "Export").replace(/[\\/?*[\]:]/g, "-").slice(0, 31));
  ws.addRow(d.headers);
  d.rows.forEach((r) => ws.addRow(r));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B2A5B" } };
  head.height = 22;
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: Math.max(1, d.headers.length) } };
  ws.columns.forEach((col, i) => {
    const max = Math.max(d.headers[i]?.length ?? 8, ...d.rows.slice(0, 500).map((r) => String(r[i] ?? "").length));
    col.width = Math.min(50, Math.max(10, max + 2));
  });
  const buf = await wb.xlsx.writeBuffer();
  const name = d.filename.replace(/[^\w.-]+/g, "_");
  return new Response(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}.xlsx"`,
    },
  });
});

/** Traitement potentiellement long : délai étendu (Vercel). */
export const maxDuration = 60;
