"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "@/lib/navigation";
import {
  AlignLeft,
  ArrowDown,
  ArrowUp,
  BarChart2,
  Calendar,
  CheckSquare,
  ChevronDownSquare,
  CircleDot,
  Copy,
  Eye,
  FileUp,
  Gauge as GaugeIcon,
  ListChecks,
  Settings2,
  Hash,
  Mail,
  Plus,
  Save,
  Send,
  Trash2,
  Type,
  X,
  XCircle,
} from "lucide-react";
import { Card, CardHeader, PageHeader } from "@/components/ui/layout";
import { Tabs, useTabState } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Switch, Textarea } from "@/components/ui/form";
import { Badge, PageLoader } from "@/components/ui/feedback";
import { MenuItem, Popover, useConfirm } from "@/components/ui/overlay";
import { useToast } from "@/components/ui/toast";
import { EXAM_STATUS } from "@/components/exam/shared";
import type { FieldType, FormField } from "@/components/form/field-input";
import { useQuery } from "@/hooks/use-query";
import { useCourses } from "@/hooks/use-data";
import { api } from "@/lib/client";
import { cn, toLocalInput } from "@/lib/utils";

type Draft = Omit<FormField, "id"> & { id?: string; _key: string };
type FormDetail = {
  id: string;
  title: string;
  description: string | null;
  status: "draft" | "published" | "closed";
  opens_at: string | null;
  closes_at: string | null;
  audience: string;
  course_id: string | null;
  allow_multiple: boolean;
  allow_edit: boolean;
  is_anonymous: boolean;
  fields: FormField[];
};

const TYPES: { type: FieldType; label: string; icon: React.ReactNode }[] = [
  { type: "short_text", label: "Texte court", icon: <Type className="h-4 w-4" /> },
  { type: "long_text", label: "Paragraphe", icon: <AlignLeft className="h-4 w-4" /> },
  { type: "single", label: "Choix unique", icon: <CircleDot className="h-4 w-4" /> },
  { type: "multiple", label: "Cases à cocher", icon: <CheckSquare className="h-4 w-4" /> },
  { type: "dropdown", label: "Liste déroulante", icon: <ChevronDownSquare className="h-4 w-4" /> },
  { type: "number", label: "Nombre", icon: <Hash className="h-4 w-4" /> },
  { type: "date", label: "Date", icon: <Calendar className="h-4 w-4" /> },
  { type: "email", label: "E-mail", icon: <Mail className="h-4 w-4" /> },
  { type: "scale", label: "Échelle (1-5, 1-10…)", icon: <GaugeIcon className="h-4 w-4" /> },
  { type: "file", label: "Fichier", icon: <FileUp className="h-4 w-4" /> },
];
const rid = () => Math.random().toString(36).slice(2, 9);
const hasOptions = (t: FieldType) => t === "single" || t === "multiple" || t === "dropdown";

export default function FormBuilder({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const { data: form, refetch, mutate } = useQuery<FormDetail>(`/api/forms/${id}`);
  const { data: courses } = useCourses();
  const [fields, setFields] = useState<Draft[]>([]);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useTabState<"questions" | "settings">("questions", ["questions", "settings"]);
  const [saving, setSaving] = useState(false);
  const [meta, setMeta] = useState({ title: "", description: "", opens_at: "", closes_at: "", audience: "students", course_id: "", allow_multiple: false, allow_edit: true, is_anonymous: false });

  useEffect(() => {
    if (!form || dirty) return;
    setFields(form.fields.map((f) => ({ ...f, _key: f.id })));
    setMeta({
      title: form.title,
      description: form.description || "",
      opens_at: toLocalInput(form.opens_at),
      closes_at: toLocalInput(form.closes_at),
      audience: form.audience,
      course_id: form.course_id || "",
      allow_multiple: form.allow_multiple,
      allow_edit: form.allow_edit,
      is_anonymous: form.is_anonymous,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);

  const upd = (i: number, p: Partial<Draft>) => {
    setFields((x) => x.map((f, j) => (j === i ? { ...f, ...p } : f)));
    setDirty(true);
  };

  const save = useCallback(async () => {
    setSaving(true);
    try {
      await api(`/api/forms/${id}`, {
        method: "PATCH",
        body: {
          title: meta.title,
          description: meta.description || null,
          opens_at: meta.opens_at ? new Date(meta.opens_at).toISOString() : null,
          closes_at: meta.closes_at ? new Date(meta.closes_at).toISOString() : null,
          audience: meta.course_id ? "course" : meta.audience,
          course_id: meta.course_id || null,
          allow_multiple: meta.allow_multiple,
          allow_edit: meta.allow_edit,
          is_anonymous: meta.is_anonymous,
        },
      });
      await api(`/api/forms/${id}/fields`, {
        method: "PUT",
        body: { fields: fields.map(({ _key, ...f }) => (void _key, { ...f, options: hasOptions(f.type) ? f.options.filter((o) => o.label.trim()) : [] })) },
      });
      setDirty(false);
      toast.success("Formulaire enregistré");
      refetch();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }, [id, meta, fields, toast, refetch]);

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [save]);

  const setStatus = async (status: FormDetail["status"]) => {
    if (dirty) await save();
    await api(`/api/forms/${id}`, { method: "PATCH", body: { status } }).then(
      () => {
        mutate((f) => (f ? { ...f, status } : f));
        toast.success(status === "published" ? "Formulaire publié — destinataires notifiés" : status === "closed" ? "Formulaire fermé" : "Statut mis à jour");
      },
      (e) => toast.error(e.message)
    );
  };

  if (!form) return <PageLoader label="Chargement du formulaire…" />;

  return (
    <>
      <PageHeader
        title={meta.title || "Formulaire"}
        description={
          <span className="flex items-center gap-2">
            <Badge tone={EXAM_STATUS[form.status].tone} dot>
              {EXAM_STATUS[form.status].label}
            </Badge>
            {fields.length} champ(s) {dirty && <span className="text-amber-600">· non enregistré</span>}
          </span>
        }
        actions={
          <>
            <Link href={`/forms/${id}`} target="_blank">
              <Button size="sm" variant="ghost" icon={<Eye className="h-4 w-4" />}>
                Aperçu
              </Button>
            </Link>
            <Link href={`/dashboard/forms/${id}/responses`}>
              <Button size="sm" icon={<BarChart2 className="h-4 w-4" />}>
                Statistiques
              </Button>
            </Link>
            {form.status === "draft" ? (
              <Button size="sm" variant="success" icon={<Send className="h-4 w-4" />} onClick={() => setStatus("published")}>
                Publier
              </Button>
            ) : form.status === "published" ? (
              <Button size="sm" icon={<XCircle className="h-4 w-4" />} onClick={() => setStatus("closed")}>
                Fermer
              </Button>
            ) : (
              <Button size="sm" onClick={() => setStatus("published")}>
                Rouvrir
              </Button>
            )}
            <Button size="sm" variant="primary" loading={saving} icon={<Save className="h-4 w-4" />} onClick={save}>
              Enregistrer
            </Button>
          </>
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        className="mb-6"
        items={[
          { value: "questions", label: "Questions", icon: <ListChecks />, count: fields.length },
          { value: "settings", label: "Diffusion & options", icon: <Settings2 /> },
        ]}
      />
      <div className="mx-auto max-w-3xl">
        {tab === "questions" && (
        <div className="space-y-4">
          <Card className="p-5">
            <Input value={meta.title} onChange={(e) => (setMeta({ ...meta, title: e.target.value }), setDirty(true))} className="h-11 text-lg font-semibold" />
            <Textarea
              value={meta.description}
              onChange={(e) => (setMeta({ ...meta, description: e.target.value }), setDirty(true))}
              placeholder="Description / consignes"
              className="mt-3 min-h-[60px]"
            />
          </Card>
          {fields.map((f, i) => (
            <Card key={f._key} className="overflow-hidden">
              <div className="flex items-center gap-2 border-b border-line bg-subtle/60 px-4 py-2">
                <span className="text-xs font-semibold text-muted">#{i + 1}</span>
                <Select size="sm" menuWidth={200} value={f.type} onChange={(e) => upd(i, { type: e.target.value as FieldType, options: hasOptions(e.target.value as FieldType) && !f.options.length ? [{ id: rid(), label: "" }, { id: rid(), label: "" }] : f.options })} className="w-44">
                  {TYPES.map((t) => (
                    <option key={t.type} value={t.type}>
                      {t.label}
                    </option>
                  ))}
                </Select>
                <div className="ml-auto flex items-center gap-1">
                  <Switch size="sm" checked={f.required} onChange={(v) => upd(i, { required: v })} label={<span className="text-xs">Obligatoire</span>} />
                  <Icon disabled={i === 0} onClick={() => (setFields((x) => { const a = [...x]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; return a; }), setDirty(true))}>
                    <ArrowUp className="h-4 w-4" />
                  </Icon>
                  <Icon disabled={i === fields.length - 1} onClick={() => (setFields((x) => { const a = [...x]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; return a; }), setDirty(true))}>
                    <ArrowDown className="h-4 w-4" />
                  </Icon>
                  <Icon onClick={() => (setFields((x) => { const a = [...x]; a.splice(i + 1, 0, { ...f, id: undefined, _key: rid(), options: f.options.map((o) => ({ ...o, id: rid() })) }); return a; }), setDirty(true))}>
                    <Copy className="h-4 w-4" />
                  </Icon>
                  <Icon onClick={() => (setFields((x) => x.filter((_, j) => j !== i)), setDirty(true))}>
                    <Trash2 className="h-4 w-4" />
                  </Icon>
                </div>
              </div>
              <div className="space-y-3 p-4">
                <Input value={f.label} onChange={(e) => upd(i, { label: e.target.value })} placeholder="Question / libellé" className="font-medium" />
                <input value={f.help ?? ""} onChange={(e) => upd(i, { help: e.target.value || null })} placeholder="Texte d'aide (optionnel)" className="w-full bg-transparent text-sm text-muted outline-none placeholder:text-faint" />
                {hasOptions(f.type) && (
                  <div className="space-y-2">
                    {f.options.map((o, k) => (
                      <div key={o.id} className="flex items-center gap-2">
                        <span className={cn("h-4 w-4 border-2 border-line-strong", f.type === "multiple" ? "rounded" : "rounded-full")} />
                        <Input value={o.label} onChange={(e) => upd(i, { options: f.options.map((x) => (x.id === o.id ? { ...x, label: e.target.value } : x)) })} placeholder={`Option ${k + 1}`} className="h-8" />
                        <Icon onClick={() => upd(i, { options: f.options.filter((x) => x.id !== o.id) })}>
                          <X className="h-4 w-4" />
                        </Icon>
                      </div>
                    ))}
                    <button onClick={() => upd(i, { options: [...f.options, { id: rid(), label: "" }] })} className="ml-6 inline-flex items-center gap-1 text-sm text-accent">
                      <Plus className="h-4 w-4" /> Option
                    </button>
                  </div>
                )}
                {(f.type === "scale" || f.type === "number") && (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-muted">Min</span>
                    <Input type="number" value={f.config.min ?? (f.type === "scale" ? 1 : "")} onChange={(e) => upd(i, { config: { ...f.config, min: e.target.value === "" ? undefined : Number(e.target.value) } })} className="h-8 w-20" />
                    <span className="text-muted">Max</span>
                    <Input type="number" value={f.config.max ?? (f.type === "scale" ? 5 : "")} onChange={(e) => upd(i, { config: { ...f.config, max: e.target.value === "" ? undefined : Number(e.target.value) } })} className="h-8 w-20" />
                    {f.type === "scale" && (
                      <>
                        <Input value={f.config.min_label ?? ""} onChange={(e) => upd(i, { config: { ...f.config, min_label: e.target.value } })} placeholder="Libellé min" className="h-8 w-36" />
                        <Input value={f.config.max_label ?? ""} onChange={(e) => upd(i, { config: { ...f.config, max_label: e.target.value } })} placeholder="Libellé max" className="h-8 w-36" />
                      </>
                    )}
                  </div>
                )}
              </div>
            </Card>
          ))}
          <Popover
            width={260}
            trigger={({ toggle }) => (
              <Button variant="outline" className="w-full border-dashed" icon={<Plus className="h-4 w-4" />} onClick={toggle}>
                Ajouter un champ
              </Button>
            )}
          >
            {(close) =>
              TYPES.map((t) => (
                <MenuItem
                  key={t.type}
                  icon={t.icon}
                  onClick={() => {
                    setFields((x) => [
                      ...x,
                      { _key: rid(), type: t.type, label: "", help: null, required: false, options: hasOptions(t.type) ? [{ id: rid(), label: "" }, { id: rid(), label: "" }] : [], config: t.type === "scale" ? { min: 1, max: 5 } : {} },
                    ]);
                    setDirty(true);
                    close();
                  }}
                >
                  {t.label}
                </MenuItem>
              ))
            }
          </Popover>
        </div>

        )}
        {tab === "settings" && (
        <div className="space-y-6">
          <Card>
            <CardHeader title="Diffusion" />
            <div className="space-y-4 p-5">
              <Field label="Cours">
                <Select value={meta.course_id} onChange={(e) => (setMeta({ ...meta, course_id: e.target.value }), setDirty(true))}>
                  <option value="">— Général —</option>
                  {(courses || []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              {!meta.course_id && (
                <Field label="Destinataires">
                  <Select value={meta.audience} onChange={(e) => (setMeta({ ...meta, audience: e.target.value }), setDirty(true))}>
                    <option value="students">Tous les étudiants</option>
                    <option value="teachers">Tous les enseignants</option>
                    <option value="all">Tout le monde</option>
                  </Select>
                </Field>
              )}
              <Field label="Ouverture">
                <Input type="datetime-local" value={meta.opens_at} onChange={(e) => (setMeta({ ...meta, opens_at: e.target.value }), setDirty(true))} />
              </Field>
              <Field label="À remplir avant le" hint="Affiché aux destinataires avec un compte à rebours">
                <Input type="datetime-local" value={meta.closes_at} onChange={(e) => (setMeta({ ...meta, closes_at: e.target.value }), setDirty(true))} />
              </Field>
            </div>
          </Card>
          <Card>
            <CardHeader title="Options" />
            <div className="space-y-2 p-5">
              <Switch checked={meta.allow_edit} onChange={(v) => (setMeta({ ...meta, allow_edit: v }), setDirty(true))} label="Modifier sa réponse" description="Jusqu'à la fermeture" />
              <Switch checked={meta.allow_multiple} onChange={(v) => (setMeta({ ...meta, allow_multiple: v }), setDirty(true))} label="Réponses multiples" />
              <Switch checked={meta.is_anonymous} onChange={(v) => (setMeta({ ...meta, is_anonymous: v }), setDirty(true))} label="Réponses anonymes" description="Les noms sont masqués dans le rapport" />
            </div>
          </Card>
          <Button
            variant="ghost"
            className="w-full text-red-600"
            icon={<Trash2 className="h-4 w-4" />}
            onClick={async () => {
              if (await confirm({ title: "Supprimer ce formulaire ?", message: "Toutes les réponses seront supprimées.", danger: true, confirmLabel: "Supprimer" })) {
                await api(`/api/forms/${id}`, { method: "DELETE" });
                router.push("/dashboard/forms");
              }
            }}
          >
            Supprimer le formulaire
          </Button>
        </div>
        )}
      </div>
    </>
  );
}

function Icon({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className="grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-hover hover:text-fg disabled:opacity-30">
      {children}
    </button>
  );
}
