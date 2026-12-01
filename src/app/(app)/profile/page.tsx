"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, FileText, KeyRound, Loader2, Save, ShieldCheck, Trash2, Upload, UserRound } from "lucide-react";
import { Card, PageHeader } from "@/components/ui/layout";
import { Tabs, useTabState } from "@/components/ui/tabs";
import { Button, TextButton } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { PasswordInput } from "@/components/ui/password-input";
import { Avatar, Badge, PageLoader, Loader } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { DocList, UploadModal, type Doc } from "@/components/documents-panel";
import { PushToggle } from "@/components/push-prompt";
import { useQuery } from "@/hooks/use-query";
import { api } from "@/lib/client";
import { fmtDate, fmtDateTime, ROLE_LABEL } from "@/lib/utils";

type Me = {
  id: string;
  username: string;
  matricule: string | null;
  email: string | null;
  first_name: string;
  middle_name: string;
  last_name: string;
  full_name: string;
  gender: "M" | "F" | null;
  phone: string | null;
  birth_date: string | null;
  address: string | null;
  role: "admin" | "teacher" | "student";
  title: string | null;
  promotion: string | null;
  department: string | null;
  avatar_url: string | null;
  bio: string | null;
  last_login_at: string | null;
  created_at: string;
};

const TABS = ["info", "security", "documents"] as const;
type Tab = (typeof TABS)[number];

export default function ProfilePage() {
  const toast = useToast();
  const { data: me, refetch } = useQuery<Me>("/api/me");
  const { data: docs, refetch: refetchDocs } = useQuery<Doc[]>(me && me.role !== "student" ? "/api/documents?scope=mine" : null, { live: ["documents"] });
  const [tab, setTab] = useTabState<Tab>("info", TABS);
  const [f, setF] = useState({ phone: "", address: "", bio: "", birth_date: "", gender: "" });
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [saving, setSaving] = useState(false);
  const [upload, setUpload] = useState(false);
  // Tous les hooks AVANT le « if (!me) return » (sinon l'ordre des hooks change entre deux rendus)
  const [avatarBusy, setAvatarBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (me) setF({ phone: me.phone || "", address: me.address || "", bio: me.bio || "", birth_date: me.birth_date?.slice(0, 10) || "", gender: me.gender || "" });
  }, [me]);

  if (!me)
    return (
      <PageLoader label="Chargement du profil…" />
    );

  const saveProfile = async () => {
    setSaving(true);
    try {
      await api("/api/me", { method: "PATCH", body: { ...f, gender: f.gender || null, birth_date: f.birth_date || null } });
      toast.success("Profil mis à jour");
      refetch();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const changePw = async () => {
    if (pw.next !== pw.confirm) return toast.error("Les deux mots de passe ne correspondent pas");
    try {
      await api("/api/me/password", { body: { current: pw.current, password: pw.next } });
      toast.success("Mot de passe modifié", "Vos autres sessions ont été déconnectées.");
      setPw({ current: "", next: "", confirm: "" });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const avatar = async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    setAvatarBusy(true);
    try {
      await api("/api/me/avatar", { form: fd });
      toast.success("Photo mise à jour");
      refetch();
      setTimeout(() => window.location.reload(), 400);
    } catch (e) {
      toast.error((e as Error).message);
      setAvatarBusy(false);
    }
  };

  const roleLabel = ROLE_LABEL[me.role];
  const showTitle = me.title && me.title.toLowerCase() !== roleLabel.toLowerCase();

  return (
    <>
      <PageHeader title="Mon profil" description="Vos informations personnelles, votre sécurité et vos documents." />
      <div className="grid items-start gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        {/* ── Carte d'identité (fixe au défilement) ── */}
        <Card className="p-6 lg:sticky lg:top-6">
          <div className="flex flex-col items-center text-center">
            <div className="relative">
              <Avatar name={me.full_name} src={me.avatar_url} size={96} />
              {avatarBusy && (
                <span className="absolute inset-0 grid place-items-center rounded-full bg-black/45 text-white">
                  <Loader2 className="h-6 w-6 animate-spin" />
                </span>
              )}
              <button
                onClick={() => fileRef.current?.click()}
                disabled={avatarBusy}
                title="Changer la photo"
                className="absolute bottom-0 right-0 grid h-8 w-8 place-items-center rounded-full border border-line bg-surface text-muted hover:text-fg"
              >
                <Camera className="h-4 w-4" />
              </button>
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && avatar(e.target.files[0])} />
            </div>
            <h2 className="mt-4 text-lg font-semibold">{me.full_name}</h2>
            <p className="text-sm text-muted">@{me.username}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              <Badge tone="navy">{roleLabel}</Badge>
              {showTitle && <Badge>{me.title}</Badge>}
              {me.promotion && <Badge tone="blue">{me.promotion}</Badge>}
            </div>
            {me.avatar_url && (
              <TextButton
                onClick={async () => {
                  await api("/api/me/avatar", { method: "DELETE" });
                  refetch();
                }}
                icon={<Trash2 className="h-3 w-3" />}
                className="mt-3 inline-flex items-center gap-1 text-xs text-muted hover:text-red-600"
              >
                Retirer la photo
              </TextButton>
            )}
          </div>
          <dl className="mt-6 space-y-2.5 border-t border-line pt-5 text-sm">
            {[
              ["Matricule", me.matricule],
              ["E-mail", me.email],
              ["Département", me.department],
              ["Membre depuis", fmtDate(me.created_at)],
              ["Dernière connexion", fmtDateTime(me.last_login_at)],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3">
                <dt className="text-muted">{k}</dt>
                <dd className="truncate text-right font-medium">{v || "—"}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-faint">Nom, matricule et e-mail sont gérés par l&apos;administration.</p>
        </Card>

        {/* ── Onglets ── */}
        <div className="min-w-0">
          <Tabs
            value={tab}
            onChange={setTab}
            className="mb-5"
            items={[
              { value: "info", label: "Informations", icon: <UserRound /> },
              { value: "security", label: "Sécurité", icon: <ShieldCheck /> },
              // Pas de documents personnels pour les étudiants
              ...(me.role === "student" ? [] : [{ value: "documents" as const, label: "Mes documents", icon: <FileText />, count: docs?.length }]),
            ]}
          />

          {tab === "info" && (
            <Card>
              <div className="grid gap-4 p-5 sm:grid-cols-2">
                <Field label="Téléphone">
                  <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="+243 …" />
                </Field>
                <Field label="Date de naissance">
                  <Input type="date" value={f.birth_date} onChange={(e) => setF({ ...f, birth_date: e.target.value })} />
                </Field>
                <Field label="Sexe">
                  <Select value={f.gender} onChange={(e) => setF({ ...f, gender: e.target.value })}>
                    <option value="">—</option>
                    <option value="M">Masculin</option>
                    <option value="F">Féminin</option>
                  </Select>
                </Field>
                <Field label="Adresse">
                  <Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
                </Field>
                <Field label="À propos" className="sm:col-span-2">
                  <Textarea value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} />
                </Field>
              </div>
              <div className="flex justify-end border-t border-line px-5 py-3">
                <Button variant="primary" loading={saving} icon={<Save className="h-4 w-4" />} onClick={saveProfile}>
                  Enregistrer
                </Button>
              </div>
            </Card>
          )}

          {tab === "info" && (
            <Card className="p-5">
              <PushToggle />
            </Card>
          )}

          {tab === "security" && (
            <Card>
              <div className="flex items-center gap-3 border-b border-line px-5 py-4">
                <KeyRound className="h-4 w-4 text-muted" />
                <div>
                  <div className="text-[15px] font-semibold">Changer le mot de passe</div>
                  <div className="text-xs text-muted">Vos autres sessions seront déconnectées.</div>
                </div>
              </div>
              <div className="grid max-w-xl gap-4 p-5">
                <Field label="Mot de passe actuel">
                  <PasswordInput withIcon={false} value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" />
                </Field>
                <Field label="Nouveau mot de passe">
                  <PasswordInput withIcon={false} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" />
                </Field>
                <Field label="Confirmer">
                  <PasswordInput withIcon={false} value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" />
                </Field>
              </div>
              <div className="flex justify-end border-t border-line px-5 py-3">
                <Button variant="primary" disabled={!pw.current || !pw.next} onClick={changePw}>
                  Changer le mot de passe
                </Button>
              </div>
            </Card>
          )}

          {tab === "documents" && me.role !== "student" && (
            <Card>
              <div className="flex items-center justify-between border-b border-line px-5 py-4">
                <div>
                  <div className="text-[15px] font-semibold">Mes documents</div>
                  <div className="text-xs text-muted">Documents personnels, visibles par vous seul.</div>
                </div>
                <Button size="sm" variant="primary" icon={<Upload className="h-4 w-4" />} onClick={() => setUpload(true)}>
                  Ajouter
                </Button>
              </div>
              <div className="px-5 pb-3">
                {docs ? <DocList docs={docs} canDelete={() => true} onChanged={refetchDocs} /> : <Loader label="Chargement des documents…" size="md" className="py-10" />}
              </div>
            </Card>
          )}
        </div>
      </div>
      <UploadModal open={upload} onClose={() => setUpload(false)} onDone={refetchDocs} personal />
    </>
  );
}
