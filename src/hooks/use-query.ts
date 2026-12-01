"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { cacheAge, cacheGet, cacheHas, cacheSet, onInvalidate, trackMount } from "@/lib/query-cache";
import { useRealtime, useRealtimeCtx, type Signal } from "@/components/realtime-provider";

interface Options {
  /** Portées temps réel qui déclenchent un rechargement (ex. ["grades"]). */
  live?: string[];
  /** Filtre optionnel sur le signal reçu. */
  when?: (s: Signal) => boolean;
  /** Intervalle de rafraîchissement (ms). Par défaut : 30 s si le temps réel n'est pas connecté, sinon 5 min (filet de sécurité). */
  poll?: number;
}

/** Données plus récentes que ce délai : pas de rechargement au retour sur la page / l'onglet (le temps réel suffit). */
const FRESH_MS = 15_000;

/**
 * Chargement de données toujours à jour, en limitant les appels serveur :
 *  - cache court (20 s) pour une navigation fluide, jamais d'ancien état après une action ;
 *  - rechargement silencieux sur signal temps réel, retour sur l'onglet, retour arrière (bfcache) ;
 *  - polling de secours si le temps réel est indisponible.
 */
export function useQuery<T>(url: string | null, opts: Options = {}) {
  const [data, setData] = useState<T | undefined>(() => (url ? cacheGet<T>(url) : undefined));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => Boolean(url) && !(url && cacheGet(url)));
  const ctrl = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { connected, quiet } = useRealtimeCtx();
  const connectedRef = useRef(connected);
  connectedRef.current = connected;

  const load = useCallback(
    async (silent = false) => {
      if (!url) return;
      ctrl.current?.abort();
      const c = new AbortController();
      ctrl.current = c;
      if (!silent && !cacheHas(url)) setLoading(true);
      try {
        const d = await api<T>(url, { signal: c.signal });
        if (c.signal.aborted) return;
        cacheSet(url, d);
        setData(d);
        setError(null);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError((e as Error).message);
      } finally {
        if (!c.signal.aborted) setLoading(false);
      }
    },
    [url]
  );

  // Montage / changement d'URL : on n'affiche le cache que s'il est récent
  useEffect(() => {
    if (!url) {
      setData(undefined);
      setLoading(false);
      return;
    }
    const cached = cacheGet<T>(url);
    setData(cached);
    setLoading(cached === undefined);
    // Données toutes fraîches et temps réel actif : inutile de rappeler le serveur
    if (cached === undefined || cacheAge(url) > FRESH_MS || !connectedRef.current) load(cached !== undefined);
    const untrack = trackMount(url);
    return () => {
      untrack();
      ctrl.current?.abort();
    };
  }, [url, load]);

  const reloadSoon = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => load(true), 200);
  }, [load]);

  // Une action a modifié des données (ici ou dans un autre onglet)
  useEffect(() => onInvalidate(reloadSoon), [reloadSoon]);

  // Temps réel
  const whenRef = useRef(opts.when);
  whenRef.current = opts.when;
  useRealtime(opts.live, (s) => {
    if (whenRef.current && !whenRef.current(s)) return;
    reloadSoon();
  });

  // Polling de secours
  useEffect(() => {
    // Connecté : filet de sécurité toutes les 5 min. Étudiant (sans temps réel) : 5 min aussi,
    // les données sont rechargées à chaque navigation. Personnel avec temps réel coupé : 30 s.
    const every = opts.poll ?? (opts.live?.length ? (connected || quiet ? 300_000 : 30_000) : 0);
    if (!every || !url) return;
    const t = setInterval(() => document.visibilityState === "visible" && load(true), every);
    return () => clearInterval(t);
  }, [opts.poll, opts.live?.length, connected, quiet, url, load]);

  // Retour sur l'onglet, retour arrière depuis le cache du navigateur, reconnexion réseau
  useEffect(() => {
    // Retour sur l'onglet : rechargement seulement si les données ont plus de 15 s
    const stale = () => !url || cacheAge(url) > FRESH_MS;
    const onVis = () => document.visibilityState === "visible" && stale() && load(true);
    const onShow = (e: PageTransitionEvent) => e.persisted && load(true);
    const onOnline = () => load(true);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pageshow", onShow);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pageshow", onShow);
      window.removeEventListener("online", onOnline);
    };
  }, [load]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const mutate = useCallback(
    (updater: T | undefined | ((prev: T | undefined) => T | undefined)) => {
      setData((prev) => {
        const next = typeof updater === "function" ? (updater as (p: T | undefined) => T | undefined)(prev) : updater;
        if (url) cacheSet(url, next);
        return next;
      });
    },
    [url]
  );

  const refetch = useCallback(() => load(true), [load]);
  return { data, error, loading, refetch, mutate };
}
