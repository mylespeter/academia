"use client";

import { useEffect, useRef, useState } from "react";
import { BookOpen, Camera, KeyRound, Loader2, ShieldCheck, UserRound } from "lucide-react";
import { Tabs } from "@/components/ui/tabs";
import { Drawer } from "@/components/ui/overlay";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Switch } from "@/components/ui/form";
import { Avatar, Badge, Loader } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client";
import { fmtDateTime } from "@/lib/utils";
import { useCourses, type UserRow } from "@/hooks/use-data";

type Form = {
  first_name: string;
  middle_name: string;
  last_name: string;
  username: string;
  matricule: string;
  email: string;
  role: "admin" | "teacher" | "student";
  title: string;
  promotion: string;
  department: string;
  gender: "" | "M" | "F";
  phone: string;
  password: string;
  is_active: boolean;
  must_change_password: boolean;
  course_ids: string[];
};

const empty: Form = {
  first_name: "",
  middle_name: "",
  last_name: "",
  username: "",
  matricule: "",
  email: "",
  role: "student",
  title: "",
  promotion: "",
  department: "",
  gender: "",
  phone: "",
  password: "",
  is_active: true,
  must_change_password: true,
  course_ids: [],
};

export function UserDrawer({ open, onClose, user, onSaved }: { open: boolean; onClose: () => void; user: UserRow | null; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<Form>(empty);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<"identity" | "account" | "courses">("identity");
  const [avatar, setAvatar] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { data: courses } = useCourses();

  useEffect(() => {
    if (!open) return;
    setTab("identity");
    if (user) {
      setF({
        ...empty,
        first_name: user.first_name,
        middle_name: user.middle_name,
        last_name: user.last_name,
        username: user.username,
        matricule: user.matricule || "",
        email: user.email || "",
        role: user.role,
        title: user.title || "",
        promotion: user.promotion || "",
        department: user.department || "",
        gender: user.gender || "",
        phone: user.phone || "",
        is_active: user.is_active,
        must_change_password: user.must_change_password,
      });
      setAvatar(user.avatar_url);
    } else {
      setF(empty);
      setAvatar(null);
    }
  }, [open, user]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        first_name: f.first_name,
        middle_name: f.middle_name,
        last_name: f.last_name,
        matricule: f.matricule || null,
        email: f.email || null,
        role: f.role,
        title: f.title || null,
        promotion: f.promotion || null,
        department: f.department || null,
        gender: f.gender || null,
        phone: f.phone || null,
        is_active: f.is_active,
        must_change_password: f.must_change_password,
      };
      if (f.username) payload.username = f.username;
      if (f.password) payload.password = f.password;
      if (user) {
        await api(`/api/users/${user.id}`, { method: "PATCH", body: payload });
        toast.success("Utilisateur mis à jour");
      } else {
        const r = await api<{ username: string }>("/api/users", { body: { ...payload, course_ids: f.course_ids } });
        toast.success("Compte créé", `Nom d'utilisateur : ${r.username}`);
      }
      onSaved();
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const [avatarBusy, setAvatarBusy] = useState(false);
  const uploadAvatar = async (file: File) => {
    if (!user) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("user_id", user.id);
    setAvatarBusy(true);
    try {
      const r = await api<{ avatar_url: string }>("/api/me/avatar", { form: fd });
      setAvatar(r.avatar_url);
      onSaved();
      toast.success("Photo mise à jour");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAvatarBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={user ? "Modifier l'utilisateur" : "Nouvel utilisateur"}
      width={520}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button variant="primary" loading={saving} onClick={save}>
            {user ? "Enregistrer" : "Créer le compte"}
          </Button>
        </>
      }
    >
      {user && (
        <div className="mb-5 flex items-center gap-4 rounded-xl border border-line p-4">
          <div className="relative">
            <Avatar name={user.full_name} src={avatar} size={56} />
            {avatarBusy && (
              <span className="absolute inset-0 grid place-items-center rounded-full bg-black/45 text-white">
                <Loader2 className="h-5 w-5 animate-spin" />
              </span>
            )}
            <button
              onClick={() => fileRef.current?.click()}
              disabled={avatarBusy}
              title="Changer la photo"
              className="absolute -bottom-1 -right-1 grid h-6 w-6 place-items-center rounded-full border border-line bg-surface text-muted hover:text-fg disabled:cursor-wait"
            >
              <Camera className="h-3.5 w-3.5" />
            </button>
            <input ref={fileRef} type="file" hidden accept="image/*" onChange={(e) => e.target.files?.[0] && uploadAvatar(e.target.files[0])} />
          </div>
          <div className="min-w-0 text-sm">
            <div className="font-semibold">{user.full_name}</div>
            <div className="text-muted">@{user.username}</div>
            <div className="mt-1 text-xs text-faint">Dernière connexion : {fmtDateTime(user.last_login_at)}</div>
          </div>
        </div>
      )}
      <Tabs
        value={tab}
        onChange={setTab}
        className="mb-5"
        items={[
          { value: "identity", label: "Identité", icon: <UserRound /> },
          { value: "account", label: "Compte & accès", icon: <ShieldCheck /> },
          ...(!user ? [{ value: "courses" as const, label: "Cours", icon: <BookOpen />, count: f.course_ids.length || undefined }] : []),
        ]}
      />
      {tab === "identity" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nom" required>
            <Input value={f.last_name} onChange={(e) => set("last_name", e.target.value)} />
          </Field>
          <Field label="Postnom">
            <Input value={f.middle_name} onChange={(e) => set("middle_name", e.target.value)} />
          </Field>
          <Field label="Prénom" required>
            <Input value={f.first_name} onChange={(e) => set("first_name", e.target.value)} />
          </Field>
          <Field label="Sexe">
            <Select value={f.gender} onChange={(e) => set("gender", e.target.value as Form["gender"])}>
              <option value="">—</option>
              <option value="M">Masculin</option>
              <option value="F">Féminin</option>
            </Select>
          </Field>
          <Field label="Matricule">
            <Input value={f.matricule} onChange={(e) => set("matricule", e.target.value)} />
          </Field>
          <Field label="Téléphone">
            <Input value={f.phone} onChange={(e) => set("phone", e.target.value)} />
          </Field>
          <Field label="E-mail (école)" className="col-span-2">
            <Input type="email" value={f.email} onChange={(e) => set("email", e.target.value)} />
          </Field>
          <Field label={f.role === "student" ? "Promotion" : "Titre"}>
            {f.role === "student" ? (
              <Input value={f.promotion} onChange={(e) => set("promotion", e.target.value)} placeholder="ex. L1 Informatique" />
            ) : (
              <Input value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="ex. Prof., CT, Ass." />
            )}
          </Field>
          <Field label="Département">
            <Input value={f.department} onChange={(e) => set("department", e.target.value)} />
          </Field>
        </div>
      )}
      {tab === "account" && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Rôle">
              <Select value={f.role} onChange={(e) => set("role", e.target.value as Form["role"])}>
                <option value="student">Étudiant</option>
                <option value="teacher">Enseignant</option>
                <option value="admin">Administrateur</option>
              </Select>
            </Field>
            <Field label="Nom d'utilisateur" hint={!user ? "Généré automatiquement si vide" : undefined}>
              <Input value={f.username} onChange={(e) => set("username", e.target.value)} />
            </Field>
          </div>
          <Field label={user ? "Nouveau mot de passe" : "Mot de passe"} hint={user ? "Laisser vide pour ne pas changer" : "Vide = mot de passe par défaut (Paramètres)"}>
            <Input type="text" value={f.password} onChange={(e) => set("password", e.target.value)} icon={<KeyRound className="h-4 w-4" />} />
          </Field>
          <div className="space-y-2 rounded-xl border border-line p-3">
            <Switch checked={f.is_active} onChange={(v) => set("is_active", v)} label="Compte actif" description="Un compte désactivé ne peut plus se connecter" />
            <Switch checked={f.must_change_password} onChange={(v) => set("must_change_password", v)} label="Changer le mot de passe à la prochaine connexion" />
          </div>
        </div>
      )}
      {tab === "courses" && !user && (
        <div>
          <div className="mb-2 text-[13px] font-medium">{f.role === "student" ? "Inscrire aux cours" : "Assigner aux cours"}</div>
          <div className="flex flex-wrap gap-1.5">
            {(courses || []).map((c) => {
              const on = f.course_ids.includes(c.id);
              return (
                <button
                  key={c.id}
                  onClick={() => set("course_ids", on ? f.course_ids.filter((x) => x !== c.id) : [...f.course_ids, c.id])}
                  className={on ? "rounded-full" : "rounded-full opacity-60 hover:opacity-100"}
                >
                  <Badge tone={on ? "blue" : "gray"}>
                    {c.code} · {c.name}
                  </Badge>
                </button>
              );
            })}
            {!courses ? <Loader label="Chargement des cours…" size="md" className="py-6" /> : !courses.length && <p className="text-sm text-muted">Aucun cours pour l&apos;instant.</p>}
          </div>
        </div>
      )}
    </Drawer>
  );
}
