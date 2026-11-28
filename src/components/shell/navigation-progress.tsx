"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/**
 * Barre de progression en haut de la zone de contenu pendant la navigation
 * entre les pages (démarre au clic sur un lien interne, se termine quand
 * la nouvelle page est affichée).
 */
export function NavigationProgress({ fixed = false }: { fixed?: boolean }) {
  const pathname = usePathname();
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const [width, setWidth] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const current = useRef(pathname);

  // Démarrage au clic sur un lien interne
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const href = a.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("/api/") || /^(https?:|mailto:|tel:)/.test(href)) return;
      const url = new URL(href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      start();
    };
    // Navigation déclenchée par le code (ex. clic sur une ligne de tableau) : window.dispatchEvent(new Event("nav:start"))
    const onStart = () => start();
    document.addEventListener("click", onClick, true);
    window.addEventListener("nav:start", onStart);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("nav:start", onStart);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fin quand la route a changé
  useEffect(() => {
    if (pathname === current.current) return;
    current.current = pathname;
    finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  function start() {
    if (timer.current) clearInterval(timer.current);
    setState("loading");
    setWidth(8);
    timer.current = setInterval(() => setWidth((w) => (w < 85 ? w + (90 - w) * 0.08 : w)), 120);
    setTimeout(() => current.current === window.location.pathname && finish(), 8000);
  }
  function finish() {
    if (timer.current) clearInterval(timer.current);
    setWidth(100);
    setState("done");
    setTimeout(() => {
      setState("idle");
      setWidth(0);
    }, 300);
  }

  return (
    <div className={cn("pointer-events-none inset-x-0 top-0 z-[70] h-[3px] overflow-hidden", fixed ? "fixed" : "absolute")}>
      <div
        className={cn("h-full bg-brand-500 transition-[width,opacity] duration-200 ease-out", state === "idle" ? "opacity-0" : "opacity-100")}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}

