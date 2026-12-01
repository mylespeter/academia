"use client";

import { useEffect, useMemo, useState } from "react";
import { PieChart, Scale } from "lucide-react";
import { Card } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { Modal } from "@/components/ui/overlay";
import { useToast } from "@/components/ui/toast";
import { Donut } from "@/components/ui/charts";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";
import { weightCategories, weightingActive, type WAssessment } from "@/lib/weighting";
import type { Sheet } from "./types";

/** Pondération par type d'évaluation (ex. TD & TP 15 %, Interrogation 20 %, Exposés 15 %, Examens 50 %). */
export function WeightsCard({ sheet, included, onSaved }: { sheet: Sheet; included: WAssessment[]; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const active = weightingActive(sheet.weights);
  const cats = useMemo(() => weightCategories(included, sheet.weights), [included, sheet.weights]);
  const shown = cats.filter((c) => c.percent > 0);
  const sum = shown.reduce((t, c) => t + c.percent, 0);
  // Types pondérés mais sans évaluation dans la fiche : leur part est répartie sur les autres
  const orphan = (sheet.weights ?? []).filter((w) => w.percent > 0 && !cats.some((c) => c.key === w.category_key));

  return (
    <>
      <Card className="mb-4 p-4">
        {!active ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-subtle text-muted">
              <Scale className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1 basis-56">
              <div className="text-sm font-semibold">Pas de pondération</div>
              <p className="text-xs text-muted">Le total est la somme des cotes. Donnez un pourcentage à chaque type d&apos;évaluation pour calculer un total /100.</p>
            </div>
            <Button size="sm" variant="outline" icon={<PieChart className="h-4 w-4" />} onClick={() => setOpen(true)} disabled={!cats.length}>
              Définir la pondération
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-6">
            <div className="shrink-0">
              <Donut
                size={130}
                legend={false}
                data={shown.map((c) => ({ label: c.name, value: c.percent, color: c.color }))}
                center={
                  <div className="text-center">
                    <div className="text-xl font-bold tabular">{Math.round(sum)} %</div>
                  </div>
                }
              />
            </div>
            <div className="min-w-0 flex-1 basis-64">
              <div className="mb-3 flex items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Pondération</span>
                <Button size="xs" variant="outline" className="ml-auto" onClick={() => setOpen(true)}>
                  Modifier
                </Button>
              </div>
              <div className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
                {shown.map((c) => (
                  <div key={c.key} className="flex min-w-0 items-baseline gap-2">
                    <span className="h-3 w-3 shrink-0 translate-y-0.5 rounded-full" style={{ background: c.color }} />
                    <b className="shrink-0 text-lg tabular">{c.percent} %</b>
                    <span className="truncate text-sm text-muted">{c.name}</span>
                  </div>
                ))}
              </div>
              {(sum !== 100 || orphan.length > 0) && (
                <p className="mt-2 text-xs text-amber-600">
                  Certains types pondérés n&apos;ont pas d&apos;évaluation dans la fiche : le total est ramené sur {Math.round(sum)} %.
                </p>
              )}
            </div>
          </div>
        )}
      </Card>
      <WeightsModal open={open} onClose={() => setOpen(false)} sheet={sheet} included={included} onSaved={onSaved} />
    </>
  );
}

function WeightsModal({ open, onClose, sheet, included, onSaved }: { open: boolean; onClose: () => void; sheet: Sheet; included: WAssessment[]; onSaved: () => void }) {
  const toast = useToast();
  // Tous les types présents dans le cours (même exclus de la fiche)
  const cats = useMemo(() => weightCategories(sheet.assessments as WAssessment[], sheet.weights), [sheet.assessments, sheet.weights]);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setVals(Object.fromEntries(cats.map((c) => [c.key, c.percent ? String(c.percent) : ""])));
  }, [open, cats]);

  const num = (k: string) => Number(String(vals[k] ?? "").replace(",", ".")) || 0;
  const sum = Math.round(cats.reduce((t, c) => t + num(c.key), 0) * 100) / 100;
  const ok = sum === 100;

  const save = async (clear = false) => {
    if (!clear && !ok) return toast.warning(`Le total doit faire 100 % (actuellement ${sum} %)`);
    setBusy(true);
    try {
      await api("/api/grades/weights", {
        method: "PUT",
        body: { course_id: sheet.course.id, weights: clear ? [] : cats.map((c) => ({ category_key: c.key, percent: num(c.key) })).filter((w) => w.percent > 0) },
      });
      toast.success(clear ? "Pondération retirée" : "Pondération enregistrée", clear ? "Le total redevient la somme des cotes." : "Les totaux de la fiche sont recalculés.");
      onSaved();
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
      title="Pondération par type d'évaluation"
      description="Pourcentage de chaque type dans le total /100. Chaque type compte selon la part de ses points obtenus."
      footer={
        <>
          {weightingActive(sheet.weights) && (
            <Button variant="ghost" className="mr-auto text-red-600" onClick={() => save(true)} disabled={busy}>
              Retirer la pondération
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button variant="primary" loading={busy} disabled={!ok} onClick={() => save()}>
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="space-y-2">
        {cats.map((c) => {
          const inSheet = included.some((a) => c.ids.includes(a.id));
          return (
            <div key={c.key} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2">
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: c.color }} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{c.name}</div>
                <div className="text-xs text-muted">
                  {c.ids.length} évaluation(s) · /{c.max}
                  {!inSheet && " · hors fiche"}
                </div>
              </div>
              <div className="relative w-24 shrink-0">
                <Input
                  inputMode="decimal"
                  value={vals[c.key] ?? ""}
                  onChange={(e) => {
                    const v = e.target.value;
                    // Seulement des nombres entre 0 et 100
                    if (v && (!/^\d{0,3}([.,]\d{0,2})?$/.test(v) || Number(v.replace(",", ".")) > 100)) return;
                    setVals({ ...vals, [c.key]: v });
                  }}
                  placeholder="0"
                  className="pr-7 text-right font-semibold tabular"
                />
                <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-sm text-muted">%</span>
              </div>
            </div>
          );
        })}
      </div>
      <div className={cn("mt-4 flex items-center justify-between rounded-lg px-3 py-2 text-sm", ok ? "bg-success-50 text-success-700 dark:bg-success-500/10 dark:text-success-400" : "bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300")}>
        <span>Total</span>
        <b className="tabular">{sum} % {ok ? "✓" : "· doit faire 100 %"}</b>
      </div>
    </Modal>
  );
}
