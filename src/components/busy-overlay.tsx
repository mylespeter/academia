"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

/**
 * Écran de chargement plein écran pour les actions qui quittent la page
 * (déconnexion, changement de compte…). Utilisation : showBusy("Déconnexion…").
 */
export function showBusy(label = "Chargement…") {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("app:busy", { detail: label }));
}
export function hideBusy() {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("app:busy", { detail: null }));
}

export function BusyOverlay() {
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    const on = (e: Event) => setLabel((e as CustomEvent<string | null>).detail);
    // Retour arrière vers une page restée en cache : on retire l'écran
    const show = (e: PageTransitionEvent) => e.persisted && setLabel(null);
    window.addEventListener("app:busy", on);
    window.addEventListener("pageshow", show);
    return () => {
      window.removeEventListener("app:busy", on);
      window.removeEventListener("pageshow", show);
    };
  }, []);
  if (!label) return null;
  return (
    <div className="fixed inset-0 z-[300] grid place-items-center bg-bg/80 backdrop-blur-sm" role="status" aria-live="polite">
      <div className="flex items-center gap-3 rounded-xl border border-line bg-surface px-5 py-3.5 text-sm font-medium">
        <Loader2 className="h-5 w-5 animate-spin text-accent" />
        {label}
      </div>
    </div>
  );
}
