"use client";

import { useSyncExternalStore } from "react";
import { api, ApiError } from "./client";

/**
 * File d'attente hors-ligne des cotes.
 *
 * La saisie n'attend jamais le réseau : chaque cote est enregistrée
 * immédiatement sur l'appareil (localStorage), affichée tout de suite,
 * puis envoyée en arrière-plan par lots. En cas de coupure, la file
 * est conservée (même après fermeture de l'onglet) et renvoyée dès
 * que la connexion revient.
 *
 *  - Une seule entrée par (évaluation, étudiant) : la dernière saisie gagne.
 *  - Erreur réseau / serveur → nouvel essai (2 s, 5 s, 10 s, 30 s…).
 *  - Erreur de validation (4xx) → la cote est retirée de la file et signalée.
 */

export interface PendingGrade {
  assessment_id: string;
  student_id: string;
  score: number | null;
  is_absent: boolean;
  at: number;
  /** Libellé pour les messages d'erreur. */
  label?: string;
}
export interface FailedGrade extends PendingGrade {
  error: string;
}
type State = { pending: Record<string, PendingGrade>; failed: FailedGrade[]; syncing: boolean; offline: boolean; lastSync: number | null };

const KEY = "academia:grade-queue";
const BACKOFF = [2000, 5000, 10000, 30000, 60000];

let state: State = { pending: {}, failed: [], syncing: false, offline: false, lastSync: null };
let loaded = false;
let attempt = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
const subs = new Set<() => void>();
const doneListeners = new Set<(assessmentIds: string[]) => void>();

const k = (a: string, s: string) => `${a}:${s}`;

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "{}");
    state = { ...state, pending: raw.pending || {}, failed: raw.failed || [] };
  } catch {
    /* ignore */
  }
  window.addEventListener("online", () => flushSoon(0));
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    try {
      const raw = JSON.parse(e.newValue || "{}");
      set({ pending: raw.pending || {}, failed: raw.failed || [] }, false);
    } catch {
      /* ignore */
    }
  });
  if (Object.keys(state.pending).length) flushSoon(500);
}

function set(patch: Partial<State>, persist = true) {
  state = { ...state, ...patch };
  if (persist) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ pending: state.pending, failed: state.failed }));
    } catch {
      /* stockage plein : la file reste en mémoire */
    }
  }
  subs.forEach((f) => f());
}

function flushSoon(delay = 250) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(flush, delay);
}

async function flush() {
  timer = null;
  if (state.syncing) return;
  const items = Object.values(state.pending);
  if (!items.length) return;
  set({ syncing: true }, false);

  // Regroupement par évaluation (une requête par évaluation, 200 cotes max)
  const groups = new Map<string, PendingGrade[]>();
  for (const it of items) (groups.get(it.assessment_id) || groups.set(it.assessment_id, []).get(it.assessment_id)!).push(it);

  let networkError = false;
  const done: string[] = [];
  for (const [aid, list] of groups) {
    for (let i = 0; i < list.length; i += 200) {
      const chunk = list.slice(i, i + 200);
      try {
        await api("/api/grades", {
          method: "PUT",
          invalidate: false,
          body: { assessment_id: aid, entries: chunk.map((x) => ({ student_id: x.student_id, score: x.score, is_absent: x.is_absent })) },
        });
        removeSent(chunk);
        done.push(aid);
      } catch (e) {
        const status = e instanceof ApiError ? e.status : 0;
        if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
          // Rejet définitif : on isole les cotes fautives une par une si le lot contient plusieurs entrées
          if (chunk.length > 1) await sendOneByOne(aid, chunk);
          else {
            removeSent(chunk);
            set({ failed: [...state.failed, { ...chunk[0], error: (e as Error).message }].slice(-50) });
          }
          done.push(aid);
        } else {
          networkError = true;
          break;
        }
      }
    }
    if (networkError) break;
  }

  if (networkError) {
    const wait = BACKOFF[Math.min(attempt, BACKOFF.length - 1)];
    attempt++;
    set({ syncing: false, offline: true }, false);
    flushSoon(wait);
  } else {
    attempt = 0;
    set({ syncing: false, offline: false, lastSync: Date.now() }, false);
    if (done.length) doneListeners.forEach((f) => f([...new Set(done)]));
    if (Object.keys(state.pending).length) flushSoon(100); // saisies arrivées pendant l'envoi
  }
}

async function sendOneByOne(aid: string, list: PendingGrade[]) {
  for (const x of list) {
    try {
      await api("/api/grades", { method: "PUT", invalidate: false, body: { assessment_id: aid, entries: [{ student_id: x.student_id, score: x.score, is_absent: x.is_absent }] } });
      removeSent([x]);
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      if (status >= 400 && status < 500) {
        removeSent([x]);
        set({ failed: [...state.failed, { ...x, error: (e as Error).message }].slice(-50) });
      } else throw e;
    }
  }
}

/** Retire de la file les entrées envoyées, sauf si une saisie plus récente est arrivée entre-temps. */
function removeSent(sent: PendingGrade[]) {
  const pending = { ...state.pending };
  for (const x of sent) {
    const cur = pending[k(x.assessment_id, x.student_id)];
    if (cur && cur.at === x.at) delete pending[k(x.assessment_id, x.student_id)];
  }
  set({ pending });
}

/* ───────────── API publique ───────────── */

/** Enregistre une cote (instantané) et planifie l'envoi. */
export function queueGrade(g: Omit<PendingGrade, "at">) {
  load();
  const item: PendingGrade = { ...g, at: Date.now() };
  set({ pending: { ...state.pending, [k(g.assessment_id, g.student_id)]: item } });
  // Regroupement : les cotes tapées à la suite partent dans une même requête (affichage déjà instantané)
  flushSoon(state.offline ? 1000 : 2000);
}

export function retryNow() {
  load();
  attempt = 0;
  flushSoon(0);
}
export function dismissFailed() {
  set({ failed: [] });
}

/** Appelé après chaque lot envoyé avec succès (ex. recharger l'historique). */
export function onGradesSynced(fn: (assessmentIds: string[]) => void) {
  doneListeners.add(fn);
  return () => {
    doneListeners.delete(fn);
  };
}

/** Cotes encore en attente pour une évaluation (à superposer aux données du serveur). */
export function pendingFor(state: State, assessmentId: string | null) {
  if (!assessmentId) return [] as PendingGrade[];
  return Object.values(state.pending).filter((p) => p.assessment_id === assessmentId);
}

const subscribe = (f: () => void) => {
  load();
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};
const snapshot = () => state;
const serverSnapshot = () => state;

/** État de la file (réactif). */
export function useGradeQueue() {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}

/** Nombre de cotes en attente (pour l'alerte avant de quitter la page). */
export const pendingCount = () => Object.keys(state.pending).length;
