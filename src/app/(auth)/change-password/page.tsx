"use client";

import { useState } from "react";
import { AlertCircle } from "lucide-react";
import { Button, TextButton } from "@/components/ui/button";
import { showBusy } from "@/components/busy-overlay";
import { Label } from "@/components/ui/form";
import { PasswordInput } from "@/components/ui/password-input";
import { api } from "@/lib/client";

export default function ChangePasswordPage() {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw !== pw2) return setError("Les deux mots de passe ne correspondent pas");
    setLoading(true);
    setError(null);
    try {
      await api("/api/me/password", { body: { password: pw } });
      window.location.href = "/";
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="text-center">
        <h1 className="text-xl font-semibold tracking-tight">Nouveau mot de passe</h1>
        <p className="mt-1 text-sm text-muted">Choisissez votre mot de passe personnel pour continuer.</p>
      </div>
      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      )}
      <div>
        <Label htmlFor="pw">Nouveau mot de passe</Label>
        <PasswordInput id="pw" autoFocus autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required />
      </div>
      <div>
        <Label htmlFor="pw2">Confirmer</Label>
        <PasswordInput id="pw2" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required />
      </div>
      <Button type="submit" variant="primary" size="lg" className="h-10 w-full text-sm" loading={loading}>
        Enregistrer et continuer
      </Button>
      <TextButton
        className="inline-flex w-full items-center justify-center gap-1.5 text-center text-xs text-muted hover:text-fg"
        onClick={async () => {
          showBusy("Déconnexion…");
          await api("/api/auth/logout", { method: "POST" }).catch(() => {});
          window.location.replace("/login");
        }}
      >
        Se déconnecter
      </TextButton>
    </form>
  );
}
