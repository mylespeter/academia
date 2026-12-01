"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { dropUnmounted } from "@/lib/query-cache";

export const REALTIME_TOPIC = "academia";

export type Signal = {
  scope: string;
  ids?: string[];
  course_id?: string | null;
  user_ids?: string[];
  sid?: string;
  [k: string]: unknown;
};
type Listener = (s: Signal) => void;

interface Ctx {
  /** Au moins un canal temps réel est connecté (flux serveur ou Supabase). */
  connected: boolean;
  /** Alias historique de `connected`. */
  enabled: boolean;
  /**
   * Étudiants : pas de connexion temps réel (économise le quota Supabase gratuit de 200 connexions).
   * Les pages se rafraîchissent à chaque navigation et toutes les 5 minutes.
   */
  quiet: boolean;
  online: Set<string>;
  people: { id: string; name: string; role: string }[];
  subscribe: (fn: Listener) => () => void;
}

const RealtimeCtx = createContext<Ctx>({ connected: false, enabled: false, quiet: false, online: new Set(), people: [], subscribe: () => () => {} });

let sb: Promise<SupabaseClient | null> | null = null;
/** Client Supabase chargé à la demande : ~150 Ko de JavaScript en moins au premier affichage. */
function supabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return Promise.resolve(null);
  if (!sb)
    sb = import("@supabase/supabase-js").then(({ createClient }) =>
      createClient(url, key, { auth: { persistSession: false }, realtime: { params: { eventsPerSecond: 20 } } })
    ).catch(() => {
      sb = null;
      return null;
    });
  return sb;
}

/**
 * Temps réel à deux canaux :
 *  1. /api/live (Server-Sent Events) — marche partout sans configuration ;
 *  2. Supabase Realtime (Broadcast) — utile en hébergement multi-instances.
 * Les signaux reçus deux fois sont dédoublonnés (sid).
 * La présence (« en ligne ») passe par Supabase + battement de cœur en base.
 */
export function RealtimeProvider({ user, children }: { user: { id: string; name: string; role: string }; children: ReactNode }) {
  const listeners = useRef(new Set<Listener>());
  const seen = useRef<string[]>([]);
  const [sseUp, setSseUp] = useState(false);
  const [sbUp, setSbUp] = useState(false);
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [people, setPeople] = useState<Ctx["people"]>([]);

  const dispatch = (s: Signal) => {
    if (s.sid) {
      if (seen.current.includes(s.sid)) return;
      seen.current.push(s.sid);
      if (seen.current.length > 200) seen.current.splice(0, 100);
    }
    dropUnmounted();
    listeners.current.forEach((fn) => fn(s));
  };
  const dispatchRef = useRef(dispatch);
  dispatchRef.current = dispatch;

  // 1. Flux serveur (SSE) — désactivé sur Vercel (Supabase Realtime suffit)
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    if (process.env.NEXT_PUBLIC_VERCEL_ENV || process.env.NEXT_PUBLIC_REALTIME_SSE === "off") return;
    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let closed = false;
    let failures = 0;
    let everOpened = false;
    const open = () => {
      es = new EventSource("/api/live");
      es.onopen = () => {
        everOpened = true;
        failures = 0;
        setSseUp(true);
      };
      es.onmessage = (e) => {
        try {
          dispatchRef.current(JSON.parse(e.data));
        } catch {
          /* ignore */
        }
      };
      es.onerror = () => {
        setSseUp(false);
        if (es?.readyState === EventSource.CLOSED && !closed) {
          failures++;
          // Serveur qui refuse le flux (204, hébergement serverless…) : on abandonne
          if (!everOpened && failures >= 2) return;
          retry = setTimeout(open, Math.min(30_000, 5000 * failures));
        }
      };
    };
    open();
    return () => {
      closed = true;
      if (retry) clearTimeout(retry);
      es?.close();
    };
  }, []);

  // 2. Supabase Realtime (diffusion + présence) — réservé au personnel
  const quiet = user.role === "student";
  useEffect(() => {
    if (quiet) return;
    let client: SupabaseClient | null = null;
    let stopped = false;
    const channels: RealtimeChannel[] = [];
    // Démarrage après l'affichage de la page : le temps réel ne retarde jamais le premier rendu
    const start = (c: SupabaseClient | null) => {
    if (!c || stopped) return;
    client = c;

    const bus = client
      .channel(REALTIME_TOPIC)
      .on("broadcast", { event: "change" }, ({ payload }) => dispatchRef.current(payload as Signal))
      .subscribe((status) => setSbUp(status === "SUBSCRIBED"));
    channels.push(bus);

    const presence = client.channel("academia-presence", { config: { presence: { key: user.id } } });
    presence
      .on("presence", { event: "sync" }, () => {
        const state = presence.presenceState() as Record<string, { id?: string; name?: string; role?: string }[]>;
        setOnline(new Set(Object.keys(state)));
        setPeople(Object.entries(state).map(([id, metas]) => ({ id, name: metas[0]?.name || "", role: metas[0]?.role || "" })));
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") await presence.track({ id: user.id, name: user.name, role: user.role, at: Date.now() });
      });
    channels.push(presence);
    };
    const idle = (cb: () => void) => ("requestIdleCallback" in window ? window.requestIdleCallback(cb, { timeout: 2000 }) : setTimeout(cb, 300));
    idle(() => supabase().then(start));

    return () => {
      stopped = true;
      channels.forEach((c) => client?.removeChannel(c));
    };
  }, [quiet, user.id, user.name, user.role]);

  // Plus de battement de cœur : « vu à » est mis à jour par le serveur à chaque appel API
  // (voir getCurrentUser), et la présence en direct passe par Supabase Realtime.

  const connected = sseUp || sbUp;
  const value = useMemo<Ctx>(
    () => ({
      connected,
      enabled: connected,
      quiet,
      online,
      people,
      subscribe: (fn) => {
        listeners.current.add(fn);
        return () => listeners.current.delete(fn);
      },
    }),
    [connected, quiet, online, people]
  );

  return <RealtimeCtx.Provider value={value}>{children}</RealtimeCtx.Provider>;
}

export const useRealtimeCtx = () => useContext(RealtimeCtx);

/** Écoute les signaux temps réel pour certaines portées. */
export function useRealtime(scopes: string[] | undefined, fn: Listener) {
  const { subscribe } = useRealtimeCtx();
  const ref = useRef(fn);
  ref.current = fn;
  const key = (scopes || []).join(",");
  useEffect(() => {
    if (!key) return;
    const set = new Set(key.split(","));
    return subscribe((s) => {
      if (set.has(s.scope)) ref.current(s);
    });
  }, [key, subscribe]);
}

/**
 * Un utilisateur est « en ligne » s'il est présent sur le canal Supabase,
 * ou s'il a fait une action il y a moins de 5 minutes (« vu à » mis à jour toutes les 2 min au plus).
 */
export function useIsOnline() {
  const { online } = useRealtimeCtx();
  return (id: string, lastSeen?: string | null) =>
    online.has(id) || (lastSeen ? Date.now() - new Date(lastSeen).getTime() < 300_000 : false);
}
