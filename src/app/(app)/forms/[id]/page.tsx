"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "@/lib/navigation";
import { ArrowLeft, Check, CheckCircle2, Clock, ListChecks, Lock, Send } from "lucide-react";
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

  const isFilled = (v: unknown) => !(v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length));
  const filled = f.fields.filter((fld) => isFilled(answers[fld.id])).length;
  const progress = f.fields.length ? Math.round((filled / f.fields.length) * 100) : 0;

  if (done)
    return (
      <div className="mx-auto max-w-lg pt-6">
        <Card className="p-8 text-center sm:p-10">
          <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-success-50 text-success-600 dark:bg-success-500/10">
            <CheckCircle2 className="h-8 w-8" />
          </span>
          <h1 className="mt-5 text-xl font-semibold sm:text-2xl">Réponse enregistrée</h1>
          <p className="mt-2 text-sm text-muted">Merci, votre réponse à « {f.title} » a bien été envoyée.</p>
          <div className="mt-7 flex flex-col-reverse justify-center gap-2 sm:flex-row">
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
      </div>
    );

  return (
    <div className="mx-auto max-w-2xl pb-28 sm:pb-10">
      <button onClick={() => router.back()} className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
        <ArrowLeft className="h-4 w-4" /> Retour
      </button>

      {/* En-tête */}
      <Card className="overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-navy-900 via-brand-600 to-success-500" />
        <div className="p-5 sm:p-7">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-muted">
            {f.course_name && (
              <Badge tone="blue" className="max-w-full truncate">
                {f.course_name}
              </Badge>
            )}
            {f.is_anonymous && <Badge tone="purple">Anonyme</Badge>}
            {f.author_name && <span className="truncate">par {f.author_name}</span>}
          </div>
          <h1 className="mt-3 text-xl font-semibold leading-tight tracking-tight sm:text-2xl">{f.title}</h1>
          {f.description && <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-muted">{f.description}</p>}

          <div className="mt-5 flex flex-wrap gap-2 text-[13px]">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-subtle px-2.5 py-1 text-muted">
              <ListChecks className="h-3.5 w-3.5" /> {f.fields.length} question{f.fields.length > 1 ? "s" : ""}
            </span>
            {f.closes_at && (
              <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1", f.window === "open" ? "bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300" : "bg-subtle text-muted")}>
                <Clock className="h-3.5 w-3.5" />
                {f.window === "open" ? `Jusqu'au ${fmtDateTime(f.closes_at)} · ${countdown(f.closes_at)}` : `Fermé le ${fmtDateTime(f.closes_at)}`}
              </span>
            )}
          </div>

          {answered && !f.allow_multiple && (
            <div className="mt-4 flex items-start gap-3 rounded-xl border border-success-200 bg-success-50 px-3.5 py-3 text-sm text-success-700 dark:border-success-500/20 dark:bg-success-500/10 dark:text-success-400">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-medium">Déjà répondu le {fmtDateTime(f.my_responses[0].submitted_at)}</div>
                {f.allow_edit && f.window === "open" && <div className="mt-0.5 opacity-80">Vous pouvez encore modifier vos réponses.</div>}
              </div>
            </div>
          )}
          {locked && f.window !== "open" && (
            <div className="mt-4 flex items-start gap-3 rounded-xl border border-line bg-subtle px-3.5 py-3 text-sm text-muted">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              {f.window === "upcoming" ? `Ouvre le ${fmtDateTime(f.opens_at)}` : "Ce formulaire n'accepte plus de réponses."}
            </div>
          )}
        </div>
      </Card>

      {/* Questions */}
      <div className="mt-4 space-y-3">
        {f.fields.map((fld, i) => {
          const ok = isFilled(answers[fld.id]);
          return (
            <Card key={fld.id} id={`f-${fld.id}`} className={cn("scroll-mt-24 p-4 transition sm:p-6", errors[fld.id] && "border-red-400 ring-1 ring-red-400/40")}>
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    "mt-px grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold tabular",
                    ok ? "bg-success-600 text-white" : "bg-subtle text-muted"
                  )}
                >
                  {ok ? <Check className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <label className="block break-words text-[15px] font-medium leading-snug">
                    {fld.label}
                    {fld.required && <span className="ml-1 text-red-500">*</span>}
                  </label>
                  {fld.help && <p className="mt-1 text-[13px] text-muted">{fld.help}</p>}
                </div>
              </div>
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
              {errors[fld.id] && <p className="mt-2 text-xs font-medium text-red-600">Ce champ est obligatoire</p>}
            </Card>
          );
        })}
      </div>

      {/* Envoi : barre fixe en bas sur téléphone */}
      {!locked && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:static sm:mt-5 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
          <div className="mx-auto flex max-w-2xl items-center gap-4">
            <div className="min-w-0 flex-1">
              <div className="text-xs text-muted tabular">
                {filled} / {f.fields.length} répondu{filled > 1 ? "es" : "e"}
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-hover">
                <div className="h-full rounded-full bg-success-500 transition-all" style={{ width: `${progress}%` }} />
              </div>
            </div>
            <Button variant="primary" size="lg" loading={busy} onClick={submit} icon={<Send className="h-4 w-4" />} className="shrink-0">
              {editing && !f.allow_multiple ? "Mettre à jour" : "Envoyer"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
