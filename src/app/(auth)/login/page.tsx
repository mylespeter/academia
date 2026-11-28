"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/form";
import { PasswordInput } from "@/components/ui/password-input";
import { api } from "@/lib/client";

function LoginForm() {
  const params = useSearchParams();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const r = await api<{ redirect: string }>("/api/auth/login", { body: { identifier: identifier.trim(), password, next: params.get("next") ?? undefined } });
      window.location.href = r.redirect;
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="text-center">
        <h1 className="text-xl font-semibold tracking-tight">Connexion</h1>
        <p className="mt-1 text-sm text-muted">Accédez à votre espace</p>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      <div>
        <Label htmlFor="identifier">Identifiant</Label>
        <Input
          id="identifier"
          autoFocus
          autoComplete="username"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          icon={<User className="h-4 w-4" />}
          placeholder="Nom d'utilisateur, e-mail ou matricule"
          className="h-10"
          required
        />
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label htmlFor="password" className="text-[13px] font-medium">
            Mot de passe
          </label>
          <Link href="/forgot-password" className="text-xs font-medium text-accent hover:underline">
            Mot de passe oublié ?
          </Link>
        </div>
        <PasswordInput id="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required />
      </div>

      <Button type="submit" variant="primary" size="lg" className="h-10 w-full text-sm" loading={loading}>
        Se connecter
      </Button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
