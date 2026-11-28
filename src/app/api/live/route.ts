import { getCurrentUser } from "@/lib/auth";
import { localBus } from "@/lib/realtime-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Flux temps réel (Server-Sent Events).
 * Transmet uniquement des signaux d'invalidation (portée + identifiants) ;
 * les clients rechargent ensuite les données via l'API authentifiée.
 * Fonctionne sans configuration (serveur unique : dev, VPS, Docker).
 * Sur un hébergement multi-instances, Supabase Realtime prend le relais.
 */
export async function GET(req: Request) {
  // Vercel (serverless, plusieurs instances) : ce flux en mémoire ne sert à rien et coûte du temps d'exécution.
  // 204 = le navigateur arrête de se reconnecter ; Supabase Realtime prend le relais.
  if (process.env.VERCEL || process.env.REALTIME_SSE === "off") return new Response(null, { status: 204 });
  const user = await getCurrentUser().catch(() => null);
  if (!user) return new Response("Non authentifié", { status: 401 });

  const enc = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream({
    start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(enc.encode(chunk));
        } catch {
          cleanup();
        }
      };
      const onChange = (payload: unknown) => send(`data: ${JSON.stringify(payload)}\n\n`);
      localBus.on("change", onChange);
      send(`retry: 3000\n: connecté\n\n`);
      const ping = setInterval(() => send(`: ping\n\n`), 20_000);
      // Recyclage périodique de la connexion (le navigateur se reconnecte seul)
      const recycle = setTimeout(() => {
        cleanup();
        try {
          controller.close();
        } catch {
          /* déjà fermé */
        }
      }, 10 * 60_000);
      cleanup = () => {
        localBus.off("change", onChange);
        clearInterval(ping);
        clearTimeout(recycle);
      };
      req.signal.addEventListener("abort", () => cleanup());
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
