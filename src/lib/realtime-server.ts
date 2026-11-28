import "server-only";
import { EventEmitter } from "node:events";

/**
 * Diffusion temps réel via Supabase Realtime (Broadcast, API REST).
 * On ne diffuse que des signaux d'invalidation (portée + identifiants) :
 * les clients rechargent ensuite les données via l'API authentifiée.
 * Aucune donnée sensible ne transite donc par le canal public.
 */
export type RealtimeScope =
  | "users"
  | "courses"
  | "grades"
  | "assessments"
  | "exams"
  | "attempts"
  | "forms"
  | "documents"
  | "events"
  | "notifications"
  | "settings"
  | "apps";

export interface RealtimeSignal {
  scope: RealtimeScope;
  ids?: string[];
  course_id?: string | null;
  user_ids?: string[];
  [k: string]: unknown;
}

export const REALTIME_TOPIC = "academia";

/** Bus local (même processus) : alimente le flux SSE /api/live, qui fonctionne sans Supabase Realtime. */
const g = globalThis as unknown as { __academiaBus?: EventEmitter };
export const localBus = g.__academiaBus ?? (g.__academiaBus = new EventEmitter().setMaxListeners(0));

export async function emit(signal: RealtimeSignal) {
  const payload = { ...signal, at: Date.now(), sid: crypto.randomUUID() };
  localBus.emit("change", payload);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    const res = await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [{ topic: REALTIME_TOPIC, event: "change", payload, private: false }],
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(3000), // ne jamais ralentir l'API à cause du temps réel
    });
    if (!res.ok) console.warn(`[realtime] broadcast refusé (${res.status}) — vérifiez SUPABASE_SERVICE_ROLE_KEY et que Realtime est activé`);
  } catch (e) {
    console.warn("[realtime] broadcast échoué", (e as Error).message);
  }
}
