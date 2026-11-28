"use client";

import { useMemo } from "react";
import { useRouter as useNextRouter } from "next/navigation";
import { navStart } from "./client";

/**
 * useRouter de Next.js, avec la barre de chargement :
 * chaque push / replace vers une autre page affiche la progression en haut de l'écran.
 * À utiliser à la place de `useRouter` de "next/navigation".
 */
export function useRouter() {
  const r = useNextRouter();
  return useMemo(() => {
    const go = (href: string) => {
      try {
        const url = new URL(href, window.location.href);
        if (url.pathname !== window.location.pathname) navStart();
      } catch {
        navStart();
      }
    };
    return {
      ...r,
      push: (href: string, opts?: Parameters<typeof r.push>[1]) => {
        go(href);
        r.push(href, opts);
      },
      replace: (href: string, opts?: Parameters<typeof r.replace>[1]) => {
        go(href);
        r.replace(href, opts);
      },
      back: () => {
        navStart();
        r.back();
      },
    };
  }, [r]);
}
