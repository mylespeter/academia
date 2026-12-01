"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";

/**
 * Vérifie ce qu'on est en train de taper dans une case de cote.
 * Retourne la raison du refus (la frappe est alors bloquée), ou null si c'est accepté.
 * Accepte aussi les saisies en cours : « 12, », « ab », « 15/2 »…
 */
export function blockScoreTyping(text: string, max: number): string | null {
  const v = text.trim().toLowerCase();
  if (!v) return null;
  if ("absent".startsWith(v) || v === "x") return null; // a, ab, abs, absent
  if (v.startsWith("-")) return "Pas de cote négative";
  if (/^\d*[.,]?\d*\s*\/\s*\d*[.,]?\d*$/.test(v) && v.includes("/")) return null; // fraction en cours (15/20)
  if (!/^\d*[.,]?\d*$/.test(v)) return "Chiffres seulement (ou « abs »)";
  const dec = v.split(/[.,]/)[1];
  if (dec && dec.length > 2) return "2 décimales au plus";
  const n = Number(v.replace(",", "."));
  if (!Number.isNaN(n) && n > max) return `Maximum : ${max}`;
  return null;
}

/** Petite infobulle passagère (≈ 1,8 s) : explique pourquoi la frappe a été refusée. */
export function useBlockTip(ms = 1800) {
  const [tip, setTip] = useState<string | null>(null);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flash = useCallback(
    (msg: string) => {
      setTip(msg);
      if (t.current) clearTimeout(t.current);
      t.current = setTimeout(() => setTip(null), ms);
    },
    [ms]
  );
  useEffect(() => () => void (t.current && clearTimeout(t.current)), []);
  return [tip, flash] as const;
}

/** Infobulle sous la case (au-dessus de tout : jamais coupée par un tableau qui défile). */
export function ScoreTip({ anchor, message }: { anchor: RefObject<HTMLElement | null>; message: string | null }) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    if (!message || !anchor.current) return setPos(null);
    const r = anchor.current.getBoundingClientRect();
    setPos({ top: r.bottom + 6, left: r.left + r.width / 2 });
  }, [message, anchor]);
  if (!message || !pos || typeof document === "undefined") return null;
  return createPortal(
    <div role="tooltip" style={{ top: pos.top, left: pos.left }} className="pointer-events-none fixed z-[200] -translate-x-1/2">
      <div className="mx-auto h-0 w-0 border-x-[5px] border-b-[5px] border-x-transparent border-b-gray-900 dark:border-b-gray-100" />
      <div className="whitespace-nowrap rounded-md bg-gray-900 px-2 py-1 text-[11px] font-medium text-white shadow-lg dark:bg-gray-100 dark:text-gray-900">{message}</div>
    </div>,
    document.body
  );
}
