"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/overlay";
import { Button } from "@/components/ui/button";
import { Field, Input, Switch, Textarea } from "@/components/ui/form";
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
  groupingId,
  groupingTitle,
}: {
  open: boolean;
  onClose: () => void;
  courseId: string;
  existing: Assessment[];
  assessment?: Assessment | null;
  onSaved?: (id: string) => void;
  /** Évaluation de groupe : créée pour ce groupement (cases de cote pour chaque membre). */
  groupingId?: string | null;
  groupingTitle?: string | null;
}) {
  const toast = useToast();
  const { data: cats } = useCategories();
  const [f, setF] = useState({ category_id: "", number: 1, title: "", max_score: 10, weight: 1, held_on: "", description: "", is_published: true });
  const [saving, setSaving] = useState(false);
  /** Plusieurs cotations (ex. Rapport /10 + Présentation /5). Par défaut : une seule cote. */
  const [multi, setMulti] = useState(false);
  const [crit, setCrit] = useState<{ id?: string; label: string; max_score: number }[]>([]);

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
    if (assessment) {
      const c = (assessment.criteria || []).map((x) => ({ id: x.id, label: x.label, max_score: Number(x.max_score) }));
      setMulti(c.length >= 2);
      setCrit(c.length >= 2 ? c : []);
    } else if (groupingId) {
      // Évaluation de groupe : plusieurs cases de cote proposées d'emblée
      setMulti(true);
      setCrit([
        { label: "Question 1", max_score: 5 },
        { label: "Question 2", max_score: 5 },
      ]);
    } else {
      setMulti(false);
      setCrit([]);
    }
    if (!assessment && cats?.length) {
      const c = cats[0];
      setF({ category_id: c.id, number: nextNumber(c.id), title: "", max_score: Number(c.default_max), weight: 1, held_on: new Date().toISOString().slice(0, 10), description: "", is_published: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, assessment, cats, groupingId]);

  const nextNumber = (catId: string) => Math.max(0, ...existing.filter((a) => a.category_id === catId).map((a) => a.number)) + 1;
  const cat = cats?.find((c) => c.id === f.category_id);
  const label = f.title || (cat ? `${cat.name} N°${f.number}` : "");
  const critTotal = Math.round(crit.reduce((t, c) => t + (Number(c.max_score) || 0), 0) * 100) / 100;
  const maxShown = multi ? critTotal : f.max_score;

  const save = async () => {
    setSaving(true);
    try {
      if (multi) {
        if (crit.length < 2) throw new Error("Ajoutez au moins deux cotations (ou désactivez l'option)");
        if (crit.some((c) => !c.label.trim() || !(Number(c.max_score) > 0))) throw new Error("Chaque cotation a besoin d'un nom et d'un maxima");
      }
      const body = {
        ...f,
        max_score: multi ? critTotal : f.max_score,
        title: f.title || null,
        held_on: f.held_on || null,
        description: f.description || null,
        grouping_id: assessment ? (assessment.grouping_id ?? null) : (groupingId ?? null),
        criteria: multi ? crit.map((c) => ({ id: c.id ?? null, label: c.label.trim(), max_score: Number(c.max_score) })) : [],
      };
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
      title={assessment ? "Modifier l'évaluation" : groupingId ? "Nouvelle évaluation de groupe" : "Nouvelle évaluation"}
      description={
        groupingId || assessment?.grouping_id
          ? `${groupingTitle || assessment?.grouping_title ? `Groupes « ${groupingTitle || assessment?.grouping_title} » · ` : ""}${label ? `${label} · ` : ""}/${maxShown}`
          : label
            ? `${label} · /${maxShown}`
            : undefined
      }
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
        <Switch
          checked={multi}
          onChange={(v) => {
            setMulti(v);
            if (v && crit.length < 2) setCrit([{ label: "Cotation 1", max_score: f.max_score / 2 || 5 }, { label: "Cotation 2", max_score: f.max_score / 2 || 5 }]);
          }}
          label={groupingId || assessment?.grouping_id ? "Plusieurs cases de cote" : "Plusieurs cotations"}
          description={
            groupingId || assessment?.grouping_id
              ? "Une case par question ou critère pour chaque membre : la cote est le total des cases."
              : "Ex. Rapport /10 + Présentation /5 : la cote est la somme. Par défaut, une seule cote."
          }
        />
        {multi ? (
          <Field label={groupingId || assessment?.grouping_id ? "Cases de cote" : "Cotations"} hint={`Total : /${critTotal}`}>
            <div className="space-y-2">
              {crit.map((c, i) => (
                <div key={c.id ?? i} className="flex items-center gap-2">
                  <span className="w-5 shrink-0 text-center text-xs text-faint tabular">{i + 1}</span>
                  <Input
                    value={c.label}
                    onChange={(e) => setCrit(crit.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                    placeholder="Nom (ex. Rapport)"
                    maxLength={80}
                    className="min-w-0 flex-1"
                  />
                  <div className="relative w-24 shrink-0">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted">/</span>
                    <Input
                      type="number"
                      min={0.5}
                      step="0.5"
                      value={c.max_score}
                      onChange={(e) => setCrit(crit.map((x, j) => (j === i ? { ...x, max_score: Number(e.target.value) } : x)))}
                      className="pl-5"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setCrit(crit.filter((_, j) => j !== i))}
                    disabled={crit.length <= 2}
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-hover hover:text-red-600 disabled:opacity-30"
                    aria-label="Retirer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <Button size="sm" variant="outline" icon={<Plus className="h-4 w-4" />} onClick={() => setCrit([...crit, { label: groupingId || assessment?.grouping_id ? `Question ${crit.length + 1}` : `Cotation ${crit.length + 1}`, max_score: 5 }])}>
                {groupingId || assessment?.grouping_id ? "Ajouter une case" : "Ajouter une cotation"}
              </Button>
              {assessment && (assessment.criteria?.length ?? 0) < 2 && assessment.graded_count > 0 && (
                <p className="text-xs text-amber-600">Les cotes déjà saisies restent telles quelles ; elles seront remplacées par la somme dès que vous coterez les cotations.</p>
              )}
            </div>
          </Field>
        ) : (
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
        )}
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
