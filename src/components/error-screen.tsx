"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCw, WifiOff } from "lucide-react";

/**
 * Écran affiché quand une page n'a pas pu se charger (le plus souvent : coupure passagère
 * entre le serveur et la base). Nouvel essai automatique, puis bouton « Réessayer ».
 */
export function ErrorScreen({ reset }: { reset: () => void; digest?: string }) {
  const [left, setLeft] = useState(5);
  const auto = useRef(0);

  useEffect(() => {
    // Deux nouveaux essais automatiques au plus (5 s puis 10 s)
    if (auto.current >= 2) return;
    const t = setInterval(() => setLeft((n) => n - 1), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (left > 0 || auto.current >= 2) return;
    auto.current++;
    setLeft(auto.current >= 2 ? -1 : 10);
    reset();
  }, [left, reset]);

  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  return (
    <div className="grid min-h-[60vh] place-items-center p-6 text-center">
      <div className="max-w-sm">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400">
          <WifiOff className="h-7 w-7" />
        </span>
        <h1 className="mt-4 text-lg font-semibold">{offline ? "Pas de connexion internet" : "Connexion lente"}</h1>
        <p className="mt-1.5 text-sm text-muted">
          {offline ? "Vérifiez que vous êtes connecté à internet (Wi-Fi ou données mobiles)." : "La page met trop de temps à se charger. Vérifiez votre connexion internet."}
        </p>
        <button
          onClick={() => {
            auto.current = 2;
            setLeft(-1);
            reset();
          }}
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-fg"
        >
          <RefreshCw className="h-4 w-4" /> Réessayer
        </button>
        {left > 0 && <p className="mt-3 text-xs text-faint">Nouvel essai automatique dans {left} s…</p>}
      </div>
    </div>
  );
}
