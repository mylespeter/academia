"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/overlay";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Switch, Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";
import { useCategories, type Assessment } from "@/hooks/use-data";

const PRESETS = [5, 10, 20, 30, 40, 50, 100];

/** Création / modification d'une évaluation : type (TD, TP, Interro…), N°, maxima, pondération. */
export function AssessmentModal({
  open,
  onClose,
  courseId,
  existing,
  assessment,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  courseId: string;
  existing: Assessment[];
  assessment?: Assessment | null;
  onSaved?: (id: string) => void;
}) {
  const toast = useToast();
  const { data: cats } = useCategories();
  const [f, setF] = useState({ category_id: "", number: 1, title: "", max_score: 10, weight: 1, held_on: "", description: "", is_published: true });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (assessment)
      setF({
        category_id: assessment.category_id,
        number: assessment.number,
        title: assessment.title || "",
        max_score: Number(assessment.max_score),
        weight: Number(assessment.weight),
        held_on: assessment.held_on?.slice(0, 10) || "",
        description: assessment.description || "",
        is_published: assessment.is_published,
      });
    else if (cats?.length) {
      const c = cats[0];
      setF({ category_id: c.id, number: nextNumber(c.id), title: "", max_score: Number(c.default_max), weight: 1, held_on: new Date().toISOString().slice(0, 10), description: "", is_published: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, assessment, cats]);

  const nextNumber = (catId: string) => Math.max(0, ...existing.filter((a) => a.category_id === catId).map((a) => a.number)) + 1;
  const cat = cats?.find((c) => c.id === f.category_id);
  const label = f.title || (cat ? `${cat.name} N°${f.number}` : "");

  const save = async () => {
    setSaving(true);
    try {
      const body = { ...f, title: f.title || null, held_on: f.held_on || null, description: f.description || null };
      if (assessment) {
        await api(`/api/assessments/${assessment.id}`, { method: "PATCH", body });
        toast.success("Évaluation mise à jour");
        onSaved?.(assessment.id);
      } else {
        const r = await api<{ id: string }>(`/api/courses/${courseId}/assessments`, { body });
        toast.success("Évaluation créée", label);
        onSaved?.(r.id);
      }
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={assessment ? "Modifier l'évaluation" : "Nouvelle évaluation"}
      description={label ? `${label} · /${f.max_score}` : undefined}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" loading={saving} onClick={save}>
            {assessment ? "Enregistrer" : "Créer"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Type de cote">
          <div className="flex flex-wrap gap-2">
            {(cats || []).map((c) => (
              <button
                key={c.id}
                onClick={() => setF((x) => ({ ...x, category_id: c.id, number: assessment ? x.number : nextNumber(c.id), max_score: assessment ? x.max_score : Number(c.default_max) }))}
                className={cn(
                  "flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition",
                  f.category_id === c.id ? "border-brand-500 bg-accent-soft text-accent" : "border-line hover:bg-hover"
                )}
              >
                <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
                {c.name}
              </button>
            ))}
          </div>
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Numéro">
            <Input type="number" min={1} value={f.number} onChange={(e) => setF({ ...f, number: Number(e.target.value) || 1 })} />
          </Field>
          <Field label="Pondération" hint="coefficient">
            <Input type="number" min={0} step="0.5" value={f.weight} onChange={(e) => setF({ ...f, weight: Number(e.target.value) })} />
          </Field>
          <Field label="Date">
            <Input type="date" value={f.held_on} onChange={(e) => setF({ ...f, held_on: e.target.value })} />
          </Field>
        </div>
        <Field label="Maxima">
          <div className="flex flex-wrap items-center gap-2">
            {PRESETS.map((p) => (
              <button
                key={p}
                onClick={() => setF({ ...f, max_score: p })}
                className={cn("h-9 rounded-lg border px-3 text-sm font-medium tabular transition", f.max_score === p ? "border-primary bg-primary text-primary-fg" : "border-line hover:bg-hover")}
              >
                /{p}
              </button>
            ))}
            <Input type="number" min={1} step="0.5" value={f.max_score} onChange={(e) => setF({ ...f, max_score: Number(e.target.value) })} className="w-24" />
          </div>
        </Field>
        <Field label="Intitulé personnalisé" hint={`Par défaut : ${cat ? `${cat.name} N°${f.number}` : "—"}`}>
          <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="optionnel" />
        </Field>
        <Field label="Description">
          <Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className="min-h-[60px]" />
        </Field>
        <Switch checked={f.is_published} onChange={(v) => setF({ ...f, is_published: v })} label="Visible par les étudiants" description="Les cotes sont visibles dès leur saisie" />
      </div>
    </Modal>
  );
}
