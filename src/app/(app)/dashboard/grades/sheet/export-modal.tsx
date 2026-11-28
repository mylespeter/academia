"use client";

import { useEffect, useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { Modal } from "@/components/ui/overlay";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Select, Switch } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import type { Sheet } from "./types";

/** Export de la fiche de cotation : choix des évaluations à inclure / exclure. */
export function ExportModal({ open, onClose, sheet, studentIds }: { open: boolean; onClose: () => void; sheet: Sheet; studentIds?: string[] }) {
  const toast = useToast();
  const [ids, setIds] = useState<string[]>([]);
  const [opts, setOpts] = useState({ empty_as: "blank", include_total: true, include_weighted: true, include_mention: true, split_names: true });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Par défaut : les colonnes cochées « dans la fiche »
    if (open) setIds(sheet.assessments.filter((a) => a.include_in_sheet).map((a) => a.id));
  }, [open, sheet.assessments]);

  const byCat = sheet.assessments.reduce<Record<string, typeof sheet.assessments>>((acc, a) => {
    (acc[a.category_name] ||= []).push(a);
    return acc;
  }, {});

  const run = async () => {
    if (!ids.length) return toast.warning("Sélectionnez au moins une évaluation");
    setBusy(true);
    try {
      const res = await fetch("/api/grades/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ course_id: sheet.course.id, assessment_ids: ids, student_ids: studentIds, ...opts }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Export impossible");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await res.blob());
      a.download = `fiche-cotation-${sheet.course.code}.xlsx`;
      a.click();
      toast.success("Fiche de cotation générée");
      onClose();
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
      size="lg"
      title="Exporter la fiche de cotation"
      description={`${sheet.course.code} — ${studentIds?.length ? `${studentIds.length} étudiant(s) sélectionné(s)` : `${sheet.students.length} étudiant(s)`}`}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" loading={busy} icon={<FileSpreadsheet className="h-4 w-4" />} onClick={run}>
            Générer le fichier Excel
          </Button>
        </>
      }
    >
      <div className="grid gap-6 md:grid-cols-[1fr_240px]">
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[13px] font-medium">Colonnes à inclure (évaluations et tests en ligne)</span>
            <span className="flex gap-3 text-xs">
              <button className="text-accent" onClick={() => setIds(sheet.assessments.map((a) => a.id))}>
                Tout
              </button>
              <button className="text-muted" onClick={() => setIds([])}>
                Aucune
              </button>
            </span>
          </div>
          <div className="space-y-3 rounded-xl border border-line p-3">
            {Object.entries(byCat).map(([cat, list]) => {
              const all = list.every((a) => ids.includes(a.id));
              const some = list.some((a) => ids.includes(a.id));
              return (
                <div key={cat}>
                  <Checkbox
                    checked={all}
                    indeterminate={!all && some}
                    onChange={() => setIds((x) => (all ? x.filter((i) => !list.some((a) => a.id === i)) : [...new Set([...x, ...list.map((a) => a.id)])]))}
                    label={<span className="font-medium">{cat}</span>}
                  />
                  <div className="ml-6 mt-1.5 flex flex-wrap gap-x-4 gap-y-1.5">
                    {list.map((a) => (
                      <Checkbox
                        key={a.id}
                        checked={ids.includes(a.id)}
                        onChange={(v) => setIds((x) => (v ? [...x, a.id] : x.filter((i) => i !== a.id)))}
                        label={
                          <span className="text-muted">
                            {a.label} <span className="text-faint">/{Number(a.max_score)}</span>
                          </span>
                        }
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="space-y-3">
          <Field label="Cases vides">
            <Select value={opts.empty_as} onChange={(e) => setOpts({ ...opts, empty_as: e.target.value })}>
              <option value="blank">Laisser vide</option>
              <option value="zero">Remplacer par 0</option>
              <option value="dash">Afficher « - »</option>
            </Select>
          </Field>
          <Switch size="sm" checked={opts.split_names} onChange={(v) => setOpts({ ...opts, split_names: v })} label={<span className="text-[13px]">Nom / Postnom / Prénom séparés</span>} />
          <Switch size="sm" checked={opts.include_total} onChange={(v) => setOpts({ ...opts, include_total: v })} label={<span className="text-[13px]">Total et %</span>} />
          <Switch size="sm" checked={opts.include_weighted} onChange={(v) => setOpts({ ...opts, include_weighted: v })} label={<span className="text-[13px]">Note pondérée /{sheet.scale ?? 10}</span>} />
          <Switch size="sm" checked={opts.include_mention} onChange={(v) => setOpts({ ...opts, include_mention: v })} label={<span className="text-[13px]">Mention</span>} />
        </div>
      </div>
    </Modal>
  );
}
