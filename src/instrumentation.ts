/**
 * Exécuté une fois au démarrage du serveur Next.js.
 * IMPORTANT : l'import doit rester dans ce bloc `if` exact pour que Next.js
 * l'exclue du bundle Edge (postgres a besoin des modules Node `net`, `tls`…).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./instrumentation-node");
  }
}
