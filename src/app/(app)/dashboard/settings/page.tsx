"use client";

import { useEffect, useState } from "react";
import { Building2, CheckCircle2, Layers, Mail, Plus, Save, Server, ShieldCheck, Trash2, XCircle } from "lucide-react";
import { Card, CardHeader, PageHeader } from "@/components/ui/layout";
import { Tabs, TabsLayout, useTabState } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Badge, PageLoader } from "@/components/ui/feedback";
import { useConfirm } from "@/components/ui/overlay";
import { useToast } from "@/components/ui/toast";
import { useQuery } from "@/hooks/use-query";
import { useCategories } from "@/hooks/use-data";
import { api } from "@/lib/client";

type Settings = {
  school: { name: string; short_name?: string; academic_year: string; email_domain: string; pass_mark: number; grade_scale?: number };
  security: { default_password: string; max_failed_logins: number; lock_minutes: number };
  status: { email: boolean; storage: boolean; realtime: boolean; auth_secret: boolean; app_url: string | null };
};

export default function SettingsPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const { data, refetch } = useQuery<Settings>("/api/settings");
  const { data: cats, refetch: refetchCats } = useCategories();
  const [school, setSchool] = useState<Settings["school"] | null>(null);
  const [sec, setSec] = useState<Settings["security"] | null>(null);
  const [newCat, setNewCat] = useState({ name: "", code: "", default_max: 10, color: "#2563eb" });
  const [tab, setTab] = useTabState<"school" | "security" | "grades" | "services">("school", ["school", "security", "grades", "services"]);

  useEffect(() => {
    if (data) {
      setSchool(data.school);
      setSec(data.security);
    }
  }, [data]);

  const save = async () => {
    try {
      await api("/api/settings", { method: "PATCH", body: { school: { ...school, pass_mark: Number(school?.pass_mark), grade_scale: Number(school?.grade_scale || 10) }, security: { ...sec, max_failed_logins: Number(sec?.max_failed_logins), lock_minutes: Number(sec?.lock_minutes) } } });
      toast.success("Paramètres enregistrés");
      refetch();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  if (!data || !school || !sec)
    return (
      <>
        <PageHeader title="Paramètres" description="Chargement…" />
        <PageLoader label="Chargement des paramètres…" />
      </>
    );
  const S = ({ ok, label }: { ok: boolean; label: string }) => (
    <div className="flex items-center justify-between py-2 text-sm">
      <span>{label}</span>
      {ok ? (
        <Badge tone="green">
          <CheckCircle2 className="h-3 w-3" /> Configuré
        </Badge>
      ) : (
        <Badge tone="red">
          <XCircle className="h-3 w-3" /> Non configuré
        </Badge>
      )}
    </div>
  );

  return (
    <>
      <PageHeader title="Paramètres" description="Établissement, sécurité, types de cotes et état des services." />
      <TabsLayout
        nav={
          <Tabs
            variant="vertical"
            value={tab}
            onChange={setTab}
            items={[
              { value: "school", label: "Établissement", icon: <Building2 />, description: "Nom, année, domaine e-mail" },
              { value: "security", label: "Sécurité", icon: <ShieldCheck />, description: "Mot de passe par défaut, verrouillage" },
              { value: "grades", label: "Types de cotes", icon: <Layers />, description: "TD, TP, Interro, Examen…", count: cats?.length },
              { value: "services", label: "Services", icon: <Server />, description: "Base, stockage, e-mail, temps réel" },
            ]}
          />
        }
      >
        {tab === "school" && (
          <Card>
            <CardHeader title="Établissement" />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <Field label="Nom de l'établissement">
                <Input value={school.name} onChange={(e) => setSchool({ ...school, name: e.target.value })} />
              </Field>
              <Field label="Année académique">
                <Input value={school.academic_year} onChange={(e) => setSchool({ ...school, academic_year: e.target.value })} />
              </Field>
              <Field label="Domaine(s) e-mail autorisé(s)" hint="ex. ecole.cd, etu.ecole.cd — vide = tous">
                <Input value={school.email_domain} onChange={(e) => setSchool({ ...school, email_domain: e.target.value })} />
              </Field>
              <Field label="Seuil de réussite (%)">
                <Input type="number" min={0} max={100} value={school.pass_mark} onChange={(e) => setSchool({ ...school, pass_mark: Number(e.target.value) })} />
              </Field>
              <Field label="Note pondérée sur" hint="Échelle de la note finale de la fiche de cotation (10 par défaut)">
                <Input type="number" min={1} max={1000} value={school.grade_scale ?? 10} onChange={(e) => setSchool({ ...school, grade_scale: Number(e.target.value) })} />
              </Field>
            </div>
            <div className="flex justify-end border-t border-line px-5 py-3">
              <Button variant="primary" icon={<Save className="h-4 w-4" />} onClick={save}>
                Enregistrer
              </Button>
            </div>
          </Card>
        )}

        {tab === "security" && (
          <Card>
            <CardHeader title="Sécurité des comptes" />
            <div className="grid gap-4 p-5 sm:grid-cols-3">
              <Field label="Mot de passe par défaut" hint="Créations et réinitialisations">
                <Input value={sec.default_password} onChange={(e) => setSec({ ...sec, default_password: e.target.value })} />
              </Field>
              <Field label="Échecs avant verrouillage">
                <Input type="number" value={sec.max_failed_logins} onChange={(e) => setSec({ ...sec, max_failed_logins: Number(e.target.value) })} />
              </Field>
              <Field label="Durée du verrouillage (min)">
                <Input type="number" value={sec.lock_minutes} onChange={(e) => setSec({ ...sec, lock_minutes: Number(e.target.value) })} />
              </Field>
            </div>
            <div className="flex justify-end border-t border-line px-5 py-3">
              <Button variant="primary" icon={<Save className="h-4 w-4" />} onClick={save}>
                Enregistrer
              </Button>
            </div>
          </Card>
        )}

        {tab === "grades" && (
          <Card>
            <CardHeader title="Types de cotes" description="Avec leur maxima par défaut (modifiable pour chaque évaluation)" />
            <div className="divide-y divide-line">
              {(cats || []).map((c) => (
                <CategoryRow
                  key={c.id}
                  c={c}
                  onChanged={refetchCats}
                  onDelete={async () => {
                    if (!(await confirm({ title: `Supprimer « ${c.name} » ?`, danger: true }))) return;
                    await api(`/api/categories/${c.id}`, { method: "DELETE" }).then(refetchCats, (e) => toast.error(e.message));
                  }}
                />
              ))}
              <div className="flex flex-wrap items-end gap-2 bg-subtle/50 px-5 py-3">
                <Field label="Nom" className="flex-1">
                  <Input value={newCat.name} onChange={(e) => setNewCat({ ...newCat, name: e.target.value })} placeholder="ex. Travail personnel" />
                </Field>
                <Field label="Code" className="w-24">
                  <Input value={newCat.code} onChange={(e) => setNewCat({ ...newCat, code: e.target.value.toUpperCase() })} placeholder="TPE" />
                </Field>
                <Field label="Max" className="w-20">
                  <Input type="number" value={newCat.default_max} onChange={(e) => setNewCat({ ...newCat, default_max: Number(e.target.value) })} />
                </Field>
                <input type="color" value={newCat.color} onChange={(e) => setNewCat({ ...newCat, color: e.target.value })} className="h-9 w-10 rounded-lg border border-line" />
                <Button
                  variant="primary"
                  icon={<Plus className="h-4 w-4" />}
                  disabled={!newCat.name || !newCat.code}
                  onClick={async () => {
                    await api("/api/categories", { body: { ...newCat, sort_order: (cats?.length ?? 0) + 1 } }).then(
                      () => (setNewCat({ name: "", code: "", default_max: 10, color: "#2563eb" }), refetchCats()),
                      (e) => toast.error(e.message)
                    );
                  }}
                >
                  Ajouter
                </Button>
              </div>
            </div>
          </Card>
        )}

        {tab === "services" && (
          <Card>
            <CardHeader title="État des services" description="Configurés via le fichier .env.local" />
            <div className="divide-y divide-line px-5">
              <S ok label="Base de données Supabase" />
              <S ok={data.status.storage} label="Stockage des fichiers" />
              <S ok={data.status.realtime} label="Temps réel" />
              <S ok={data.status.email} label="Envoi d'e-mails (SMTP)" />
              <S ok={data.status.auth_secret} label="Secret de session (AUTH_SECRET)" />
            </div>
            <div className="border-t border-line px-5 py-3">
              <Button
                size="sm"
                icon={<Mail className="h-4 w-4" />}
                disabled={!data.status.email}
                onClick={async () => {
                  await api<{ to: string }>("/api/settings/test-email", { method: "POST" }).then((r) => toast.success("E-mail de test envoyé", r.to), (e) => toast.error(e.message));
                }}
              >
                Envoyer un e-mail de test
              </Button>
            </div>
          </Card>
        )}
      </TabsLayout>
    </>
  );
}

function CategoryRow({ c, onChanged, onDelete }: { c: { id: string; name: string; code: string; default_max: number; color: string; usage: number }; onChanged: () => void; onDelete: () => void }) {
  const toast = useToast();
  const [v, setV] = useState({ name: c.name, code: c.code, default_max: Number(c.default_max), color: c.color });
  const dirty = v.name !== c.name || v.code !== c.code || v.default_max !== Number(c.default_max) || v.color !== c.color;
  return (
    <div className="flex flex-wrap items-center gap-2 px-5 py-2.5">
      <input type="color" value={v.color} onChange={(e) => setV({ ...v, color: e.target.value })} className="h-8 w-8 rounded-md border border-line" />
      <Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className="h-8 flex-1" />
      <Input value={v.code} onChange={(e) => setV({ ...v, code: e.target.value.toUpperCase() })} className="h-8 w-20" />
      <span className="text-sm text-muted">/</span>
      <Input type="number" value={v.default_max} onChange={(e) => setV({ ...v, default_max: Number(e.target.value) })} className="h-8 w-20" />
      <span className="w-24 text-xs text-muted">{c.usage} utilisation(s)</span>
      {dirty && (
        <Button size="xs" variant="primary" onClick={() => api(`/api/categories/${c.id}`, { method: "PATCH", body: v }).then(onChanged, (e) => toast.error(e.message))}>
          OK
        </Button>
      )}
      <button onClick={onDelete} disabled={c.usage > 0} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:text-red-600 disabled:opacity-30" title={c.usage ? "Utilisé : suppression impossible" : "Supprimer"}>
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
}
