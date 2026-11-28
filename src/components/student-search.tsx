"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "@/lib/navigation";
import { ArrowRight, Loader2, Search, Users } from "lucide-react";
import { Avatar, Kbd } from "@/components/ui/feedback";
import { useIsOnline } from "@/components/realtime-provider";
import { api, navStart } from "@/lib/client";
import { cn, normalize } from "@/lib/utils";

type Hit = {
  id: string;
  full_name: string;
  matricule: string | null;
  username: string;
  email: string | null;
  promotion: string | null;
  avatar_url: string | null;
  last_seen_at: string | null;
};

/**
 * Recherche d'un étudiant depuis la barre du haut (enseignant / admin).
 * Matricule, nom, postnom, prénom, nom d'utilisateur ou e-mail — autocomplétion,
 * ↑ ↓ Entrée, et ouverture directe de la fiche de l'étudiant.
 * Raccourci : Ctrl + /  (ou ⌘ + /)
 */
export function StudentSearch({ className }: { className?: string }) {
  const router = useRouter();
  const isOnline = useIsOnline();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hits, setHits] = useState<Hit[]>([]);
  const [busy, setBusy] = useState(false);
  const [hi, setHi] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const ctrl = useRef<AbortController | null>(null);

  // Requête (anti-rebond 150 ms)
  useEffect(() => {
    const term = q.trim();
    if (!term) {
      setHits([]);
      setBusy(false);
      return;
    }
    setBusy(true);
    const t = setTimeout(async () => {
      ctrl.current?.abort();
      const c = new AbortController();
      ctrl.current = c;
      try {
        const r = await api<Hit[]>(`/api/students/search?q=${encodeURIComponent(term)}&limit=8`, { signal: c.signal });
        setHits(r);
        setHi(0);
      } catch {
        /* ignore */
      } finally {
        if (!c.signal.aborted) setBusy(false);
      }
    }, 150);
    return () => clearTimeout(t);
  }, [q]);

  // Fermeture au clic extérieur + raccourci clavier
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "/") {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const go = (h: Hit) => {
    setOpen(false);
    setQ("");
    inputRef.current?.blur();
    navStart();
    router.push(`/dashboard/students/${h.id}`);
  };
  const seeAll = () => {
    setOpen(false);
    navStart();
    router.push(`/dashboard/students${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`);
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHi((h) => Math.min(hits.length, h + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHi((h) => Math.max(0, h - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (hits[hi]) go(hits[hi]);
      else seeAll();
    } else if (e.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
    }
  };

  const show = open && q.trim().length > 0;

  return (
    <div ref={boxRef} className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
      <input
        ref={inputRef}
        value={q}
        onChange={(e) => (setQ(e.target.value), setOpen(true))}
        onFocus={() => setOpen(true)}
        onKeyDown={onKey}
        placeholder="Rechercher un étudiant…"
        className="h-9 w-full rounded-lg border border-line bg-subtle pl-9 pr-16 text-[13px] outline-none placeholder:text-faint focus:border-brand-500 focus:bg-surface focus:ring-2 focus:ring-brand-500/15"
        aria-label="Rechercher un étudiant par matricule, nom, nom d'utilisateur ou e-mail"
      />
      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2">
        {busy ? <Loader2 className="h-4 w-4 animate-spin text-faint" /> : <Kbd>Ctrl /</Kbd>}
      </span>

      {show && (
        <div className="fixed inset-x-3 top-[58px] z-[80] sm:absolute sm:inset-x-auto sm:left-0 sm:right-0 sm:top-full sm:mt-1.5 sm:min-w-[360px] overflow-hidden rounded-xl border border-line bg-surface">
          {hits.length ? (
            <ul className="max-h-[400px] overflow-y-auto p-1.5">
              {hits.map((h, i) => (
                <li key={h.id}>
                  <button
                    onMouseEnter={() => setHi(i)}
                    onClick={() => go(h)}
                    className={cn("flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left", i === hi ? "bg-accent-soft" : "hover:bg-hover")}
                  >
                    <Avatar name={h.full_name} src={h.avatar_url} size={34} online={isOnline(h.id, h.last_seen_at)} />
                    <span className="min-w-0 flex-1">
                      <Mark text={h.full_name} q={q} className="block truncate text-sm font-medium" />
                      <span className="block truncate text-xs text-muted">
                        {h.matricule && (
                          <>
                            <Mark text={h.matricule} q={q} className="font-mono" /> ·{" "}
                          </>
                        )}
                        <Mark text={`@${h.username}`} q={q} />
                        {h.email && (
                          <>
                            {" "}
                            · <Mark text={h.email} q={q} />
                          </>
                        )}
                      </span>
                    </span>
                    {h.promotion && <span className="shrink-0 rounded-md bg-hover px-1.5 py-0.5 text-[11px] text-muted">{h.promotion}</span>}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-6 text-center text-sm text-muted">{busy ? "Recherche…" : "Aucun étudiant trouvé"}</p>
          )}
          <button
            onMouseEnter={() => setHi(hits.length)}
            onClick={seeAll}
            className={cn("flex w-full items-center gap-2 border-t border-line px-4 py-2.5 text-xs font-medium text-accent", hi === hits.length ? "bg-hover" : "hover:bg-hover")}
          >
            <Users className="h-3.5 w-3.5" /> Voir tous les résultats dans la liste des étudiants
            <ArrowRight className="ml-auto h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

/** Surligne le terme recherché (insensible aux accents et à la casse). */
function Mark({ text, q, className }: { text: string; q: string; className?: string }) {
  const n = normalize(q.trim());
  if (!n) return <span className={className}>{text}</span>;
  const i = normalize(text).indexOf(n);
  if (i < 0) return <span className={className}>{text}</span>;
  return (
    <span className={className}>
      {text.slice(0, i)}
      <mark className="rounded bg-brand-100 px-0.5 text-inherit dark:bg-brand-500/25">{text.slice(i, i + n.length)}</mark>
      {text.slice(i + n.length)}
    </span>
  );
}
