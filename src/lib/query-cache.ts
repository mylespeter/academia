"use client";

/**
 * Cache client partagé par useQuery.
 *
 * Règles de fraîcheur :
 *  - toute modification réussie (POST/PUT/PATCH/DELETE via api()) vide le cache
 *    et demande aux requêtes affichées de se recharger → jamais d'ancien état
 *    après une action (ex. test terminé puis retour à la liste) ;
 *  - un signal temps réel vide les entrées des pages qui ne sont pas affichées ;
 *  - une entrée de moins de MAX_AGE (10 min) est affichée tout de suite au retour
 *    sur une page, puis rafraîchie en arrière-plan (sans indicateur de chargement) ;
 *  - l'invalidation est relayée aux autres onglets (BroadcastChannel).
 */
// Données déjà vues affichées tout de suite (puis rafraîchies en silence) : navigation instantanée.
// Après une action (POST/PUT/PATCH/DELETE), le cache est vidé : jamais d'ancien état.
export const MAX_AGE = 10 * 60_000;

type Entry = { data: unknown; at: number };
const store = new Map<string, Entry>();
const mounted = new Map<string, number>();
const listeners = new Set<() => void>();

let channel: BroadcastChannel | null = null;
function bc() {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return null;
  if (!channel) {
    channel = new BroadcastChannel("academia-cache");
    channel.onmessage = () => invalidateAll(false);
  }
  return channel;
}

export const cacheGet = <T>(url: string, maxAge = MAX_AGE): T | undefined => {
  const e = store.get(url);
  if (!e) return undefined;
  if (Date.now() - e.at > maxAge) return undefined;
  return e.data as T;
};
export const cacheSet = (url: string, data: unknown) => store.set(url, { data, at: Date.now() });
export const cacheHas = (url: string) => store.has(url);
/** Âge (ms) de l'entrée en cache, Infinity si absente. */
export const cacheAge = (url: string) => {
  const e = store.get(url);
  return e ? Date.now() - e.at : Infinity;
};

export function trackMount(url: string) {
  mounted.set(url, (mounted.get(url) || 0) + 1);
  bc();
  return () => {
    const n = (mounted.get(url) || 1) - 1;
    if (n <= 0) mounted.delete(url);
    else mounted.set(url, n);
  };
}

/** Écoute les invalidations globales (les requêtes affichées se rechargent). */
export function onInvalidate(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Vide tout le cache et recharge les requêtes affichées. */
export function invalidateAll(broadcast = true) {
  store.clear();
  listeners.forEach((fn) => fn());
  if (broadcast) bc()?.postMessage("invalidate");
}

/** Un changement a eu lieu ailleurs : on oublie les pages non affichées. */
export function dropUnmounted() {
  for (const k of [...store.keys()]) if (!mounted.has(k)) store.delete(k);
}
