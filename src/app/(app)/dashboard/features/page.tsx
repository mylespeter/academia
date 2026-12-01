"use client";

import { useMemo, useState } from "react";
import { Search, UserCheck } from "lucide-react";
import { PageHeader, Card } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Input, Switch } from "@/components/ui/form";
import { Modal } from "@/components/ui/overlay";
import { PageLoader } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { useQuery } from "@/hooks/use-query";
import { api } from "@/lib/client";
import { normalize } from "@/lib/utils";
import type { FeatureConfig, FeatureKey } from "@/lib/features-shared";

type Teacher = { id: string; full_name: string; email: string };
type Payload = { config: FeatureConfig; features: { key: FeatureKey; label: string; description: string }[]; teachers: Teacher[] };

/** Activation des fonctionnalités par rôle, avec exceptions pour des enseignants précis (admin). */
export default function FeaturesPage() {
  const toast = useToast();
  const { data, mutate, refetch } = useQuery<Payload>("/api/features", { live: ["settings", "users"] });
  const [pick, setPick] = useState<FeatureKey | null>(null);
  const [q, setQ] = useState("");

  const save = async (cfg: FeatureConfig, msg: string) => {
    mutate((d) => (d ? { ...d, config: cfg } : d));
    try {
      await api("/api/features", { method: "PUT", body: { teacher: cfg.teacher, student: cfg.student, allow: cfg.allow } });
      toast.success(msg);
    } catch (e) {
      toast.error((e as Error).message);
      refetch();
    }
  };

  const teachers = useMemo(() => (data?.teachers || []).filter((t) => !q || normalize(t.full_name + " " + t.email).includes(normalize(q))), [data, q]);
  if (!data) return <PageLoader label="Chargement des fonctionnalités…" />;
  const cfg = data.config;
  const feat = data.features.find((f) => f.key === pick);

  const setRole = (role: "teacher" | "student", key: FeatureKey, on: boolean) =>
    save({ ...cfg, [role]: { ...cfg[role], [key]: on } }, on ? "Fonctionnalité activée" : "Fonctionnalité désactivée");

  const toggleAllow = (key: FeatureKey, id: string) => {
    const cur = cfg.allow[key] || [];
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    save({ ...cfg, allow: { ...cfg.allow, [key]: next } }, "Exceptions mises à jour");
  };

  return (
    <>
      <PageHeader
        title="Fonctionnalités"
        description="Activez ou désactivez des fonctionnalités pour les enseignants et les étudiants. Une fonctionnalité désactivée disparaît du menu et sa page n'est plus accessible. L'administrateur garde toujours l'accès."
      />
      <Card>
        <div className="hidden grid-cols-[1fr_120px_200px_120px] gap-4 border-b border-line px-5 py-3 text-xs font-medium uppercase tracking-wide text-muted md:grid">
          <span>Fonctionnalité</span>
          <span>Enseignants</span>
          <span>Enseignants spécifiques</span>
          <span>Étudiants</span>
        </div>
        <div className="divide-y divide-line">
          {data.features.map((f) => {
            const tOn = cfg.teacher[f.key] !== false;
            const sOn = cfg.student[f.key] !== false;
            const n = (cfg.allow[f.key] || []).length;
            return (
              <div key={f.key} className="grid items-center gap-3 px-5 py-4 md:grid-cols-[1fr_120px_200px_120px] md:gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-semibold">{f.label}</div>
                  <div className="text-xs text-muted">{f.description}</div>
                </div>
                <div className="flex items-center justify-between gap-2 md:justify-start">
                  <span className="text-xs text-muted md:hidden">Enseignants</span>
                  <Switch checked={tOn} onChange={(v) => setRole("teacher", f.key, v)} />
                </div>
                <div className="flex items-center justify-between gap-2 md:justify-start">
                  <span className="text-xs text-muted md:hidden">Enseignants spécifiques</span>
                  {tOn ? (
                    <span className="text-xs text-faint">Déjà actif pour tous</span>
                  ) : (
                    <Button size="sm" icon={<UserCheck className="h-4 w-4" />} onClick={() => { setQ(""); setPick(f.key); }}>
                      {n ? `${n} autorisé(s)` : "Choisir…"}
                    </Button>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 md:justify-start">
                  <span className="text-xs text-muted md:hidden">Étudiants</span>
                  <Switch checked={sOn} onChange={(v) => setRole("student", f.key, v)} />
                </div>
              </div>
            );
          })}
        </div>
      </Card>
      <p className="mt-3 text-xs text-muted">
        Astuce : désactivez une fonctionnalité pour tous les enseignants, puis autorisez seulement quelques enseignants dans « Enseignants spécifiques ». Les changements s&apos;appliquent en moins d&apos;une minute.
      </p>

      <Modal
        open={!!pick}
        onClose={() => setPick(null)}
        title={feat ? `${feat.label} · enseignants autorisés` : ""}
        description="Ces enseignants gardent l'accès même si la fonctionnalité est désactivée pour les autres."
        footer={<Button onClick={() => setPick(null)}>Terminer</Button>}
      >
        <Input icon={<Search className="h-4 w-4" />} placeholder="Rechercher un enseignant…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="mt-3 max-h-80 divide-y divide-line overflow-y-auto rounded-lg border border-line">
          {teachers.length === 0 && <div className="px-4 py-6 text-center text-sm text-muted">Aucun enseignant</div>}
          {teachers.map((t) => {
            const on = !!pick && (cfg.allow[pick] || []).includes(t.id);
            return (
              <label key={t.id} className="flex cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-subtle">
                <input type="checkbox" checked={on} onChange={() => pick && toggleAllow(pick, t.id)} className="h-4 w-4 accent-[var(--accent,#2563eb)]" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{t.full_name}</span>
                  <span className="block truncate text-xs text-muted">{t.email}</span>
                </span>
              </label>
            );
          })}
        </div>
      </Modal>
    </>
  );
}
