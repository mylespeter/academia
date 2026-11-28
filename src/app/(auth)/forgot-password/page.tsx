"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Mail, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { api } from "@/lib/client";

export default function ForgotPage() {
  const [identifier, setIdentifier] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const r = await api<{ message: string }>("/api/auth/forgot", { body: { identifier } });
      setSent(r.message);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  if (sent)
    return (
      <div className="text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-success-50 text-success-600 dark:bg-success-500/15">
          <MailCheck className="h-7 w-7" />
        </div>
        <h2 className="mt-4 text-xl font-semibold">Vérifiez votre boîte mail</h2>
        <p className="mt-2 text-sm text-muted">{sent}</p>
        <Link href="/login" className="mt-6 inline-flex items-center gap-1 text-sm text-accent hover:underline">
          <ArrowLeft className="h-4 w-4" /> Retour à la connexion
        </Link>
      </div>
    );

  return (
    <form onSubmit={submit} className="space-y-5">
      <Link href="/login" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
        <ArrowLeft className="h-4 w-4" /> Retour
      </Link>
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Mot de passe oublié</h2>
        <p className="mt-1 text-sm text-muted">Saisissez votre e-mail, nom d&apos;utilisateur ou matricule. Nous vous enverrons un lien de réinitialisation.</p>
      </div>
      {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</div>}
      <Field label="Identifiant">
        <Input autoFocus value={identifier} onChange={(e) => setIdentifier(e.target.value)} icon={<Mail className="h-4 w-4" />} className="h-11" required />
      </Field>
      <Button type="submit" variant="primary" size="lg" className="w-full" loading={loading}>
        Envoyer le lien
      </Button>
    </form>
  );
}
