"use client";

import { api } from "./client";

/** Notifications push côté navigateur : prise en charge, abonnement, désabonnement. */

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** iPhone / iPad : les notifications ne marchent que dans l'app installée sur l'écran d'accueil. */
export const iosNeedsInstall = () =>
  typeof window !== "undefined" &&
  /iphone|ipad|ipod/i.test(navigator.userAgent) &&
  !(window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone);

let reg: Promise<ServiceWorkerRegistration> | null = null;
export function swRegistration() {
  if (!reg) reg = navigator.serviceWorker.register("/sw.js", { scope: "/" }).then(() => navigator.serviceWorker.ready);
  return reg;
}

function keyToBytes(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Abonnement actuel de cet appareil (ou null). */
export async function currentSubscription() {
  if (!pushSupported()) return null;
  const r = await swRegistration();
  return r.pushManager.getSubscription();
}

/** Demande la permission puis abonne cet appareil. Retourne true si c'est fait. */
export async function enablePush(test = true) {
  if (!pushSupported()) throw new Error("Ce navigateur ne gère pas les notifications push.");
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!key) throw new Error("Notifications push non configurées sur le serveur.");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return false;
  const r = await swRegistration();
  const sub = (await r.pushManager.getSubscription()) ?? (await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(key) }));
  await api(`/api/push${test ? "?test=1" : ""}`, { body: sub.toJSON(), invalidate: false });
  return true;
}

export async function disablePush() {
  const sub = await currentSubscription();
  if (!sub) return;
  await api("/api/push", { method: "DELETE", body: { endpoint: sub.endpoint }, invalidate: false }).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}

/**
 * Déjà autorisé sur cet appareil : on renouvelle silencieusement l'abonnement
 * (nouveau compte sur le même téléphone, abonnement expiré…).
 */
export async function refreshPush() {
  if (!pushSupported() || Notification.permission !== "granted" || !process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) return;
  const sub = await currentSubscription();
  if (sub) await api("/api/push", { body: sub.toJSON(), invalidate: false }).catch(() => {});
  else await enablePush(false).catch(() => {});
}
