"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/form";
import { PasswordInput } from "@/components/ui/password-input";
import { api } from "@/lib/client";

function ResetForm() {
  const token = useSearchParams().get("token") || "";
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw !== pw2) return setError("Les mots de passe ne correspondent pas");
    setLoading(true);
    setError(null);
    try {
      await api("/api/auth/reset", { body: { token, password: pw } });
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  if (!token) return <p className="text-sm text-muted">Lien invalide. <Link className="text-accent" href="/forgot-password">Refaire une demande</Link></p>;
  if (done)
    return (
      <div className="text-center">
        <CheckCircle2 className="mx-auto h-12 w-12 text-success-500" />
        <h2 className="mt-4 text-xl font-semibold">Mot de passe modifié</h2>
        <p className="mt-2 text-sm text-muted">Vous pouvez maintenant vous connecter.</p>
        <Link href="/login" className="mt-6 inline-block">
          <Button variant="primary">Se connecter</Button>
        </Link>
      </div>
    );
  return (
    <form onSubmit={submit} className="space-y-5">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Nouveau mot de passe</h2>
        <p className="mt-1 text-sm text-muted">Choisissez votre nouveau mot de passe.</p>
      </div>
      {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</div>}
      <Field label="Nouveau mot de passe">
        <PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" required autoFocus />
      </Field>
      <Field label="Confirmer">
        <PasswordInput value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" required />
      </Field>
      <Button type="submit" variant="primary" size="lg" className="w-full" loading={loading}>
        Enregistrer
      </Button>
    </form>
  );
}

export default function ResetPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
