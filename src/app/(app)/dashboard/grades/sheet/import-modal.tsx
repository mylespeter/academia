"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload } from "lucide-react";
import { Modal } from "@/components/ui/overlay";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FileDrop, Select, Switch } from "@/components/ui/form";
import { Badge } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client";
import { cn, normalize } from "@/lib/utils";
import type { Sheet, SheetStudent } from "./types";

type Parsed = { filename: string; headers: string[]; rows: Record<string, string | number | null>[] };
type Cell = { raw: string | number | null; score: number | null; absent: boolean; empty: boolean; error?: string; current?: string; changed: boolean };

/**
 * Import de cotes depuis Excel :
 * 1) identification de l'étudiant (matricule ou nom)
 * 2) association colonnes → évaluations
 * 3) aperçu avec cases à cocher (lignes ET colonnes) avant import
 */
export function ImportModal({ open, onClose, sheet, onDone }: { open: boolean; onClose: () => void; sheet: Sheet; onDone: () => void }) {
  const toast = useToast();
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [idCol, setIdCol] = useState<string>("");
  const [idMode, setIdMode] = useState<"matricule" | "name">("matricule");
  const [colMap, setColMap] = useState<Record<string, string>>({}); // header → assessment id
  const [emptyAs, setEmptyAs] = useState<"skip" | "absent" | "zero">("skip");
  const [overwrite, setOverwrite] = useState(true);
  const [excludedRows, setExcludedRows] = useState<Set<number>>(new Set());
  const [excludedCols, setExcludedCols] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [onlyChanges, setOnlyChanges] = useState(false);

  const reset = () => {
    setParsed(null);
    setColMap({});
    setExcludedRows(new Set());
    setExcludedCols(new Set());
  };

  const upload = async (files: File[]) => {
    setBusy(true);
    try {
      // Lecture du fichier dans le navigateur (aucun calcul sur le serveur)
      const { readSheetFile } = await import("@/lib/xlsx");
      const { headers, rows } = await readSheetFile(files[0], { headerHints: ["matricule", "nom", "noms", "interro", "td", "tp", "examen"] });
      const p = { filename: files[0].name, headers, rows: rows.slice(0, 5000) } as Parsed;
      setParsed(p);
      // Détection de la colonne d'identification
      const mat = p.headers.find((h) => /matric|^mat|code/.test(normalize(h)));
      const name = p.headers.find((h) => /nom|etudiant|name/.test(normalize(h)));
      setIdCol(mat || name || p.headers[0]);
      setIdMode(mat ? "matricule" : "name");
      // Association auto colonnes ↔ évaluations (par code court "INT1", libellé "Interrogation N°1", …)
      const map: Record<string, string> = {};
      for (const h of p.headers) {
        const n = normalize(h).replace(/[^a-z0-9]/g, "");
        const a = sheet.assessments.filter((x) => x.kind === "assessment").find((x) => {
          const short = normalize(x.short).replace(/[^a-z0-9]/g, "");
          const label = normalize(x.label).replace(/[^a-z0-9]/g, "");
          return n === short || n === label || n.startsWith(short) || n.includes(label);
        });
        if (a && !Object.values(map).includes(a.id)) map[h] = a.id;
      }
      setColMap(map);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const matchStudent = useMemo(() => {
    const byMat = new Map(sheet.students.filter((s) => s.matricule).map((s) => [normalize(s.matricule), s]));
    const byName = new Map<string, SheetStudent>();
    for (const s of sheet.students) {
      const variants = [
        [s.last_name, s.middle_name, s.first_name],
        [s.first_name, s.last_name, s.middle_name],
        [s.last_name, s.first_name],
        [s.first_name, s.last_name],
        [s.last_name, s.middle_name],
      ];
      variants.forEach((v) => byName.set(normalize(v.filter(Boolean).join(" ")).replace(/\s+/g, " "), s));
    }
    return (raw: unknown): SheetStudent | null => {
      if (raw === null || raw === undefined) return null;
      const k = normalize(raw).replace(/\s+/g, " ");
      return idMode === "matricule" ? byMat.get(k) ?? null : byName.get(k) ?? null;
    };
  }, [sheet.students, idMode]);

  const assessments = new Map(sheet.assessments.map((a) => [a.id, a]));
  const existing = useMemo(() => new Map(sheet.grades.map((g) => [`${g.assessment_id}:${g.student_id}`, g])), [sheet.grades]);
  const mappedCols = Object.entries(colMap).filter(([, a]) => a);

  const preview = useMemo(() => {
    if (!parsed) return [];
    return parsed.rows.map((r, i) => {
      const student = matchStudent(r[idCol]);
      const cells: Record<string, Cell> = {};
      for (const [h, aid] of mappedCols) {
        const a = assessments.get(aid)!;
        const raw = r[h];
        const max = Number(a.max_score);
        const cur = student ? existing.get(`${aid}:${student.id}`) : undefined;
        const current = cur ? (cur.is_absent ? "ABS" : String(cur.score)) : undefined;
        let cell: Cell;
        if (raw === null || raw === "") {
          cell = { raw, score: emptyAs === "zero" ? 0 : null, absent: emptyAs === "absent", empty: true, current, changed: false };
        } else if (typeof raw === "string" && /^(a|abs|absent)$/i.test(raw.trim())) {
          cell = { raw, score: null, absent: true, empty: false, current, changed: false };
        } else {
          const n = Number(String(raw).replace(",", "."));
          if (Number.isNaN(n)) cell = { raw, score: null, absent: false, empty: false, error: "non numérique", current, changed: false };
          else if (n < 0 || n > max) cell = { raw, score: null, absent: false, empty: false, error: `> /${max}`, current, changed: false };
          else cell = { raw, score: Math.round(n * 100) / 100, absent: false, empty: false, current, changed: false };
        }
        const nextStr = cell.absent ? "ABS" : cell.score != null ? String(cell.score) : undefined;
        cell.changed = !cell.error && !(cell.empty && emptyAs === "skip") && nextStr !== current;
        cells[h] = cell;
      }
      return { i, raw: r, student, cells };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed, idCol, matchStudent, colMap, emptyAs, existing]);

  const visible = onlyChanges ? preview.filter((p) => Object.values(p.cells).some((c) => c.changed)) : preview;
  const unmatched = preview.filter((p) => !p.student).length;
  const errors = preview.reduce((a, p) => a + Object.values(p.cells).filter((c) => c.error).length, 0);

  const commit = async () => {
    const cols = mappedCols.filter(([h]) => !excludedCols.has(h));
    if (!cols.length) return toast.warning("Aucune colonne à importer");
    setBusy(true);
    let saved = 0;
    let skipped = 0;
    try {
      for (const [h, aid] of cols) {
        const entries = preview
          .filter((p) => p.student && !excludedRows.has(p.i))
          .map((p) => ({ p, c: p.cells[h] }))
          .filter(({ c }) => c && !c.error && !(c.empty && emptyAs === "skip"))
          .map(({ p, c }) => ({ student_id: p.student!.id, score: c.absent ? null : c.score, is_absent: c.absent }));
        if (!entries.length) continue;
        const r = await api<{ saved: number; skipped: number }>("/api/grades", { method: "PUT", body: { assessment_id: aid, entries, source: "import", overwrite } });
        saved += r.saved;
        skipped += r.skipped;
      }
      toast.success("Import terminé", `${saved} cote(s) enregistrée(s)${skipped ? `, ${skipped} existante(s) conservée(s)` : ""}`);
      onDone();
      onClose();
      reset();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="full"
      title="Importer des cotes depuis Excel"
      description={parsed ? `${parsed.filename} · ${parsed.rows.length} lignes` : "Le fichier doit contenir une colonne Matricule (ou Noms) et une colonne par évaluation."}
      footer={
        parsed && (
          <>
            <Button variant="ghost" onClick={reset}>
              Changer de fichier
            </Button>
            <Button variant="primary" loading={busy} icon={<Upload className="h-4 w-4" />} onClick={commit}>
              Importer
            </Button>
          </>
        )
      }
    >
      {!parsed ? (
        <FileDrop onFiles={upload} accept=".xlsx,.csv" label={busy ? "Analyse…" : "Déposez le fichier Excel des cotes"} hint="Astuce : exportez d'abord la fiche de cotation, remplissez-la, puis réimportez-la." />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 rounded-xl bg-subtle p-4 md:grid-cols-4">
            <Field label="Identifier l'étudiant par">
              <Select value={idMode} onChange={(e) => setIdMode(e.target.value as typeof idMode)}>
                <option value="matricule">Matricule</option>
                <option value="name">Nom complet</option>
              </Select>
            </Field>
            <Field label="Colonne">
              <Select value={idCol} onChange={(e) => setIdCol(e.target.value)}>
                {parsed.headers.map((h) => (
                  <option key={h}>{h}</option>
                ))}
              </Select>
            </Field>
            <Field label="Cases vides">
              <Select value={emptyAs} onChange={(e) => setEmptyAs(e.target.value as typeof emptyAs)}>
                <option value="skip">Ignorer (ne rien modifier)</option>
                <option value="absent">Marquer absent</option>
                <option value="zero">Mettre 0</option>
              </Select>
            </Field>
            <div className="space-y-2 pt-6">
              <Switch size="sm" checked={overwrite} onChange={setOverwrite} label={<span className="text-[13px]">Écraser les cotes existantes</span>} />
              <Switch size="sm" checked={onlyChanges} onChange={setOnlyChanges} label={<span className="text-[13px]">Afficher seulement les changements</span>} />
            </div>
          </div>

          <div>
            <div className="mb-2 text-[13px] font-medium">Colonnes du fichier → évaluations</div>
            <div className="flex flex-wrap gap-2">
              {parsed.headers
                .filter((h) => h !== idCol)
                .map((h) => (
                  <div key={h} className={cn("flex items-center gap-2 rounded-lg border px-2 py-1.5", colMap[h] ? "border-brand-300 bg-accent-soft" : "border-line")}>
                    {colMap[h] && <Checkbox checked={!excludedCols.has(h)} onChange={(v) => setExcludedCols((s) => { const n = new Set(s); v ? n.delete(h) : n.add(h); return n; })} />}
                    <span className="max-w-[140px] truncate text-xs font-medium">{h}</span>
                    <span className="text-faint">→</span>
                    <Select
                      size="sm"
                      menuWidth={240}
                      value={colMap[h] || ""}
                      onChange={(e) => setColMap((m) => ({ ...m, [h]: e.target.value }))}
                      className="w-44"
                    >
                      <option value="">ignorer</option>
                      {sheet.assessments.filter((a) => a.kind === "assessment").map((a) => (
                        <option key={a.id} value={a.id} disabled={Object.entries(colMap).some(([k, v]) => v === a.id && k !== h)}>
                          {a.label} /{Number(a.max_score)}
                        </option>
                      ))}
                    </Select>
                  </div>
                ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <Badge tone="green">
              <CheckCircle2 className="h-3 w-3" /> {preview.length - unmatched} étudiant(s) reconnu(s)
            </Badge>
            {unmatched > 0 && (
              <Badge tone="amber">
                <AlertTriangle className="h-3 w-3" /> {unmatched} ligne(s) non reconnue(s)
              </Badge>
            )}
            {errors > 0 && <Badge tone="red">{errors} valeur(s) invalide(s) ignorée(s)</Badge>}
            <Badge tone="gray">{excludedRows.size} ligne(s) exclue(s)</Badge>
          </div>

          <div className="card scrollbar-thin max-h-[48vh] overflow-auto">
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead className="sticky top-0 z-10 bg-subtle">
                <tr>
                  <th className="border-b border-line px-3 py-2 text-left">
                    <Checkbox
                      checked={excludedRows.size === 0}
                      indeterminate={excludedRows.size > 0 && excludedRows.size < preview.length}
                      onChange={(v) => setExcludedRows(v ? new Set() : new Set(preview.map((p) => p.i)))}
                    />
                  </th>
                  <th className="border-b border-line px-3 py-2 text-left font-medium text-muted">{idCol}</th>
                  <th className="border-b border-line px-3 py-2 text-left font-medium text-muted">Étudiant reconnu</th>
                  {mappedCols.map(([h, aid]) => (
                    <th key={h} className={cn("border-b border-line px-3 py-2 text-center font-medium", excludedCols.has(h) ? "text-faint line-through" : "text-muted")}>
                      {assessments.get(aid)?.short} <span className="text-faint">/{Number(assessments.get(aid)?.max_score)}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((p) => {
                  const off = excludedRows.has(p.i) || !p.student;
                  return (
                    <tr key={p.i} className={cn(off && "opacity-45")}>
                      <td className="border-b border-line px-3 py-2">
                        <Checkbox
                          checked={!excludedRows.has(p.i)}
                          disabled={!p.student}
                          onChange={(v) => setExcludedRows((s) => { const n = new Set(s); v ? n.delete(p.i) : n.add(p.i); return n; })}
                        />
                      </td>
                      <td className="border-b border-line px-3 py-2 font-mono text-xs">{String(p.raw[idCol] ?? "")}</td>
                      <td className="border-b border-line px-3 py-2">{p.student ? p.student.full_name : <Badge tone="amber">introuvable</Badge>}</td>
                      {mappedCols.map(([h]) => {
                        const c = p.cells[h];
                        return (
                          <td key={h} className="border-b border-line px-3 py-2 text-center tabular">
                            {c.error ? (
                              <span className="text-red-600" title={c.error}>
                                {String(c.raw)} ⚠
                              </span>
                            ) : c.empty && emptyAs === "skip" ? (
                              <span className="text-faint">{c.current ?? "·"}</span>
                            ) : (
                              <span className={cn(c.changed && "rounded bg-brand-50 px-1.5 font-semibold text-brand-700 dark:bg-brand-500/15 dark:text-brand-300")}>
                                {c.current && c.changed && <span className="mr-1 text-xs font-normal text-faint line-through">{c.current}</span>}
                                {c.absent ? "ABS" : c.score}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!mappedCols.length && (
              <p className="flex items-center justify-center gap-2 p-8 text-sm text-muted">
                <FileSpreadsheet className="h-4 w-4" /> Associez au moins une colonne à une évaluation.
              </p>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
