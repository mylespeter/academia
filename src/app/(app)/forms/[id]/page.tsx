"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "@/lib/navigation";
import { ArrowLeft, CheckCircle2, Clock, Lock, Send } from "lucide-react";
import { Card } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Badge, PageLoader } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { FieldInput, type FormField } from "@/components/form/field-input";
import { useQuery } from "@/hooks/use-query";
import { api } from "@/lib/client";
import { countdown, fmtDateTime, cn } from "@/lib/utils";

type FormDetail = {
  id: string;
  title: string;
  description: string | null;
  closes_at: string | null;
  opens_at: string | null;
  course_name: string | null;
  author_name: string | null;
  allow_multiple: boolean;
  allow_edit: boolean;
  is_anonymous: boolean;
  window: "open" | "upcoming" | "closed" | "draft";
  fields: FormField[];
  my_responses: { id: string; answers: Record<string, unknown>; submitted_at: string }[];
  can_edit: boolean;
};

export default function FillForm({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const toast = useToast();
  const { data: f, refetch } = useQuery<FormDetail>(`/api/forms/${id}`);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    if (f?.my_responses.length && !f.allow_multiple) {
      setAnswers(f.my_responses[0].answers);
      setEditing(f.my_responses[0].id);
    }
  }, [f]);

  if (!f) return <PageLoader label="Chargement du formulaire…" />;
  const answered = f.my_responses.length > 0;
  const locked = f.window !== "open" || (answered && !f.allow_edit && !f.allow_multiple);

  const submit = async () => {
    const missing: Record<string, boolean> = {};
    for (const fld of f.fields) {
      const v = answers[fld.id];
      if (fld.required && (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length))) missing[fld.id] = true;
    }
    setErrors(missing);
    if (Object.keys(missing).length) {
      document.getElementById(`f-${Object.keys(missing)[0]}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return toast.warning("Champs obligatoires manquants");
    }
    setBusy(true);
    try {
      await api(`/api/forms/${id}/respond`, { body: { answers, response_id: f.allow_multiple ? undefined : editing ?? undefined } });
      setDone(true);
      refetch();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (done)
    return (
      <Card className="mx-auto max-w-xl p-10 text-center">
        <CheckCircle2 className="mx-auto h-14 w-14 text-success-500" />
        <h1 className="mt-4 text-2xl font-semibold">Merci !</h1>
        <p className="mt-2 text-muted">Votre réponse a bien été enregistrée.</p>
        <div className="mt-6 flex justify-center gap-2">
          <Button onClick={() => router.back()} icon={<ArrowLeft className="h-4 w-4" />}>
            Retour
          </Button>
          {f.allow_multiple && (
            <Button variant="primary" onClick={() => (setDone(false), setAnswers({}))}>
              Nouvelle réponse
            </Button>
          )}
        </div>
      </Card>
    );

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <button onClick={() => router.back()} className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
        <ArrowLeft className="h-4 w-4" /> Retour
      </button>
      <Card className="overflow-hidden">
        <div className="h-2 bg-gradient-to-r from-navy-900 via-brand-600 to-success-500" />
        <div className="p-6">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            {f.course_name && <Badge tone="blue">{f.course_name}</Badge>}
            {f.author_name && <span>par {f.author_name}</span>}
            {f.is_anonymous && <Badge tone="purple">Anonyme</Badge>}
          </div>
          <h1 className="mt-2 text-2xl font-semibold">{f.title}</h1>
          {f.description && <p className="mt-2 whitespace-pre-wrap text-sm text-muted">{f.description}</p>}
          {f.closes_at && (
            <p className={cn("mt-4 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm", f.window === "open" ? "bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300" : "bg-hover text-muted")}>
              <Clock className="h-4 w-4" />
              {f.window === "open" ? `À remplir avant le ${fmtDateTime(f.closes_at)} — encore ${countdown(f.closes_at)}` : `Fermé le ${fmtDateTime(f.closes_at)}`}
            </p>
          )}
          {answered && !f.allow_multiple && (
            <p className="mt-3 flex items-center gap-1.5 text-sm text-success-600">
              <CheckCircle2 className="h-4 w-4" /> Vous avez déjà répondu le {fmtDateTime(f.my_responses[0].submitted_at)}
              {f.allow_edit && f.window === "open" && " — vous pouvez modifier vos réponses."}
            </p>
          )}
          {locked && f.window !== "open" && (
            <p className="mt-3 flex items-center gap-1.5 text-sm text-muted">
              <Lock className="h-4 w-4" /> {f.window === "upcoming" ? `Ouvre le ${fmtDateTime(f.opens_at)}` : "Ce formulaire n'accepte plus de réponses."}
            </p>
          )}
        </div>
      </Card>
      {f.fields.map((fld, i) => (
        <Card key={fld.id} id={`f-${fld.id}`} className={cn("p-6", errors[fld.id] && "border-red-400")}>
          <label className="block text-[15px] font-medium">
            <span className="mr-2 text-muted">{i + 1}.</span>
            {fld.label}
            {fld.required && <span className="ml-1 text-red-500">*</span>}
          </label>
          {fld.help && <p className="mt-1 text-sm text-muted">{fld.help}</p>}
          <div className="mt-4">
            <FieldInput
              field={fld}
              formId={id}
              disabled={locked}
              value={answers[fld.id]}
              onChange={(v) => {
                setAnswers((a) => ({ ...a, [fld.id]: v }));
                setErrors((e) => ({ ...e, [fld.id]: false }));
              }}
            />
          </div>
          {errors[fld.id] && <p className="mt-2 text-xs text-red-600">Ce champ est obligatoire</p>}
        </Card>
      ))}
      {!locked && (
        <div className="flex justify-end pb-10">
          <Button variant="primary" size="lg" loading={busy} onClick={submit} icon={<Send className="h-4 w-4" />}>
            {editing && !f.allow_multiple ? "Mettre à jour ma réponse" : "Envoyer"}
          </Button>
        </div>
      )}
    </div>
  );
}
