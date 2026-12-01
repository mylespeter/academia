"use client";

/** Dernier recours (erreur dans la mise en page principale) : page autonome, sans dépendance. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="fr">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#f8fafc", color: "#0f172a" }}>
        <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, textAlign: "center" }}>
          <div style={{ maxWidth: 360 }}>
            <h1 style={{ fontSize: 18, margin: 0 }}>Connexion lente ou absente</h1>
            <p style={{ fontSize: 14, color: "#64748b", marginTop: 8 }}>Vérifiez que vous êtes connecté à internet, puis réessayez.</p>
            <button
              onClick={() => reset()}
              style={{ marginTop: 20, padding: "8px 16px", borderRadius: 8, border: 0, background: "#1d4ed8", color: "#fff", fontSize: 14, cursor: "pointer" }}
            >
              Réessayer
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
