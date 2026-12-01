"use client";

import { ErrorScreen } from "@/components/error-screen";

/** Erreur dans une page de l'app : le menu reste affiché, seule la page montre l'écran d'erreur. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorScreen reset={reset} digest={error.digest} />;
}
