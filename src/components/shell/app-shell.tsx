"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRouter } from "@/lib/navigation";
import { AppWindow, Bell, Lock, ChevronsUpDown, Command, LogOut, Menu, Moon, PenSquare, Search, Sun, UserCircle2, Wifi, WifiOff, X } from "lucide-react";
import { cn, normalize, relTime, ROLE_LABEL } from "@/lib/utils";
import { Avatar, Kbd, Loader } from "@/components/ui/feedback";
import { MenuItem, MenuSeparator, Popover } from "@/components/ui/overlay";
import { ThemeToggle, useTheme } from "@/components/theme-toggle";
import { LogoMark } from "@/components/logo";
import { useQuery } from "@/hooks/use-query";
import { useRealtimeCtx } from "@/components/realtime-provider";
import { api } from "@/lib/client";
import { invalidateAll } from "@/lib/query-cache";
import { showBusy } from "@/components/busy-overlay";
import { TextButton } from "@/components/ui/button";
import { CRUMBS, navFor, type NavItem } from "./nav";
import { featureOfPath, type FeatureKey } from "@/lib/features-shared";
import { NavigationProgress } from "./navigation-progress";
import { StudentSearch } from "@/components/student-search";
import type { Role } from "@/lib/auth/jwt";

export interface ShellUser {
  id: string;
  full_name: string;
  first_name: string;
  last_name: string;
  email: string | null;
  username: string;
  role: Role;
  avatar_url: string | null;
}

type Counts = { notifications: number; pending: number };
type Notif = { id: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string };

const UserCtx = createContext<ShellUser | null>(null);
export const UserProvider = UserCtx.Provider;
/** Utilisateur connecté (côté client). */
export function useUser() {
  const u = useContext(UserCtx);
  if (!u) throw new Error("useUser doit être utilisé dans AppShell");
  return u;
}

/** Utilisateur connecté s'il y en a un (sans erreur hors de l'AppShell). */
export function useOptionalUser() {
  return useContext(UserCtx);
}

const FeatureCtx = createContext<FeatureKey[]>([]);
/** Fonctionnalités désactivées pour l'utilisateur courant (pour masquer cartes et boutons). */
export function useDisabledFeatures() {
  return useContext(FeatureCtx);
}
export const useFeature = (key: FeatureKey) => !useContext(FeatureCtx).includes(key);

export function AppShell({
  user,
  school,
  disabled: initialDisabled = [],
  children,
}: {
  user: ShellUser;
  school: { name: string; year: string };
  disabled?: FeatureKey[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: feat } = useQuery<{ disabled: FeatureKey[] }>("/api/me/features", { live: ["settings"] });
  const disabled = feat?.disabled ?? initialDisabled;
  const blocked = featureOfPath(pathname);
  const isBlocked = Boolean(blocked && disabled.includes(blocked));
  // Étudiant : « Applications » n'apparaît que si une application est activée pour sa promotion
  const { data: apps } = useQuery<{ key: string }[]>(user.role === "student" ? "/api/apps" : null, { live: ["apps"] });
  const sections = useMemo(() => {
    const base = navFor(user.role);
    const withApps =
      user.role !== "student" || !apps?.length || disabled.includes("apps")
        ? base
        : base.map((sec) =>
            sec.title === "Mon parcours" ? { ...sec, items: [...sec.items, { href: "/apps", label: "Applications", icon: AppWindow }] } : sec
          );
    // Les fonctionnalités désactivées disparaissent du menu
    return withApps
      .map((sec) => ({
        ...sec,
        items: sec.items.filter((i) => {
          const f = featureOfPath(i.href);
          return !(f && disabled.includes(f) && user.role !== "admin");
        }),
      }))
      .filter((sec) => sec.items.length);
  }, [user.role, apps?.length, disabled]);
  const [mobile, setMobile] = useState(false);
  const [palette, setPalette] = useState(false);
  const { data: counts } = useQuery<Counts>("/api/nav-counts", {
    live: ["notifications", "attempts"],
    when: (s) => s.scope !== "notifications" || !s.user_ids || s.user_ids.includes(user.id),
  });

  useEffect(() => {
    setMobile(false);
    document.getElementById("app-scroll")?.scrollTo({ top: 0 }); // retour en haut à chaque changement de page
  }, [pathname]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);

  const isActive = (i: NavItem) => (i.exact ? pathname === i.href : pathname === i.href || pathname.startsWith(i.href + "/"));
  const crumbs = pathname.split("/").filter(Boolean);

  const logout = () => logoutAndLeave();

  const sidebar = (
    <div className="flex h-full flex-col">
      {/* Établissement */}
      <div className="flex items-center gap-2 px-4 pb-3 pt-5">
        <Link href={user.role === "student" ? "/student" : "/dashboard"} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1 py-1 hover:bg-hover">
          <LogoMark size={26} />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold leading-tight">{school.name}</div>
            {school.year && <div className="text-[11px] leading-tight text-muted">{school.year}</div>}
          </div>
        </Link>
        {/* Masqué sur mobile : la croix de fermeture du menu occupe cette place */}
        <button onClick={() => setPalette(true)} className="hidden h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-surface text-muted hover:text-fg lg:grid" title="Nouvelle action">
          <PenSquare className="h-4 w-4" />
        </button>
      </div>
      {/* Actions rapides */}
      <div className="flex gap-2 px-4 pb-1">
        <button
          onClick={() => setPalette(true)}
          className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-[13px] text-muted hover:text-fg"
        >
          <Command className="h-4 w-4 shrink-0" /> <span className="truncate">Actions rapides</span>
          <span className="ml-auto hidden lg:inline-flex">
            <Kbd>⌘K</Kbd>
          </span>
        </button>
        <button onClick={() => setPalette(true)} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line bg-surface text-muted hover:text-fg">
          <Search className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {sections.map((s) => (
          <div key={s.title} className="mt-5">
            <div className="px-2.5 pb-1.5 text-xs font-medium text-faint">{s.title}</div>
            <ul className="space-y-0.5">
              {s.items.map((i) => {
                const active = isActive(i);
                const badge = i.badge ? counts?.[i.badge] : 0;
                return (
                  <li key={i.href}>
                    <Link
                      href={i.href}
                      // Pas de préchargement automatique de toutes les pages (économise des appels serveur)
                      prefetch={false}
                      className={cn(
                        "group flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] transition",
                        active ? "bg-surface font-medium text-fg  ring-1 ring-line" : "text-muted hover:bg-hover hover:text-fg"
                      )}
                    >
                      <i.icon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-navy-900 dark:text-brand-400" : "text-faint group-hover:text-muted")} />
                      <span className="flex-1 truncate">{i.label}</span>
                      {!!badge && (
                        <span className={cn("rounded-md px-1.5 text-[11px] font-medium tabular", i.badge === "pending" ? "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" : "bg-surface text-muted ring-1 ring-line")}>
                          {badge > 99 ? "99+" : badge}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Utilisateur */}
      <div className="p-3">
        <Popover
          width={240}
          trigger={({ toggle }) => (
            <button onClick={toggle} className="flex w-full items-center gap-2.5 rounded-xl border border-line bg-surface p-2 text-left hover:bg-hover">
              <Avatar name={user.full_name} src={user.avatar_url} size={34} online />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">
                  {user.first_name} {user.last_name}
                </div>
                <div className="truncate text-xs text-muted">{user.email || user.username}</div>
              </div>
              <ChevronsUpDown className="h-4 w-4 shrink-0 text-faint" />
            </button>
          )}
        >
          {(close) => <UserMenu user={user} close={close} logout={logout} />}
        </Popover>
      </div>
    </div>
  );

  return (
    <UserCtx.Provider value={user}>
      <FeatureCtx.Provider value={disabled}>
      {/* Mise en page : barre latérale sur le fond, contenu dans une boîte qui défile seule */}
      <div className="flex h-screen overflow-hidden bg-bg">
        <aside className="hidden h-screen w-[260px] shrink-0 lg:block">{sidebar}</aside>

        {mobile && (
          <div className="fixed inset-0 z-[60] lg:hidden">
            <div className="absolute inset-0 bg-slate-950/40" onClick={() => setMobile(false)} />
            <aside className="absolute inset-y-0 left-0 w-[min(300px,86vw)] animate-[var(--animate-in)] bg-bg">
              <button className="absolute right-3 top-5 z-10 grid h-8 w-8 place-items-center rounded-lg border border-line bg-surface text-muted" onClick={() => setMobile(false)} title="Fermer le menu">
                <X className="h-5 w-5" />
              </button>
              {sidebar}
            </aside>
          </div>
        )}

        <div className="flex h-screen min-w-0 flex-1 flex-col lg:py-2.5 lg:pr-2.5">
          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-surface lg:rounded-2xl lg:border lg:border-line">
            <NavigationProgress />
            <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line px-4 lg:px-6">
              <button className="rounded-lg p-1.5 text-muted hover:bg-hover lg:hidden" onClick={() => setMobile(true)}>
                <Menu className="h-5 w-5" />
              </button>
              {/* Chemin : les parents se raccourcissent, la page actuelle reste entière */}
              <nav className="flex min-w-0 flex-1 items-center gap-1.5 text-sm">
                <span className="hidden min-w-0 shrink truncate text-muted sm:inline">{school.name}</span>
                {crumbs.map((c, i) => {
                  const href = "/" + crumbs.slice(0, i + 1).join("/");
                  const label = CRUMBS[c] ?? (c.length > 20 ? "Détail" : decodeURIComponent(c));
                  const last = i === crumbs.length - 1;
                  return (
                    <span key={href} className={cn("flex items-center gap-1.5", last ? "shrink-0" : "min-w-0 shrink")}>
                      <span className={cn("shrink-0 text-faint", i === 0 && "hidden sm:inline")}>/</span>
                      {last ? (
                        <span className="whitespace-nowrap font-medium">{label}</span>
                      ) : (
                        <Link href={href} className="truncate text-muted hover:text-fg">
                          {label}
                        </Link>
                      )}
                    </span>
                  );
                })}
              </nav>
              <div className="ml-auto flex shrink-0 items-center gap-1">
                {/* Personnel : recherche directe d'un étudiant + indicateur temps réel (rien de tout ça pour un étudiant) */}
                {user.role !== "student" && (
                  <>
                    <StudentSearch className="hidden w-64 md:block xl:w-80" />
                    <Link href="/dashboard/students" className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-hover hover:text-fg md:hidden" title="Étudiants">
                      <Search className="h-[18px] w-[18px]" />
                    </Link>
                    <LiveIndicator />
                  </>
                )}
                <ThemeToggle />
                <NotificationsBell userId={user.id} count={counts?.notifications ?? 0} onOpenAll={() => router.push("/notifications")} />
                {/* Mobile : photo de profil seule, à droite */}
                <Link href="/profile" className="ml-1 shrink-0 rounded-full lg:hidden" title="Mon profil" aria-label="Mon profil">
                  <Avatar name={user.full_name} src={user.avatar_url} size={30} />
                </Link>
              </div>
            </header>
            <div id="app-scroll" className="scrollbar-thin min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
              <main className="mx-auto w-full max-w-[1600px] px-4 py-6 lg:px-8 lg:py-7">
                {isBlocked ? <FeatureOff home={user.role === "student" ? "/student" : "/dashboard"} /> : children}
              </main>
            </div>
          </div>
        </div>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} role={user.role} logout={logout} />
      </FeatureCtx.Provider>
    </UserCtx.Provider>
  );
}

/** Déconnexion : vide le cache client et renvoie vers la page de connexion. */
export async function logoutAndLeave() {
  showBusy("Déconnexion…");
  await api("/api/auth/logout", { method: "POST", invalidate: false }).catch(() => {});
  invalidateAll();
  window.location.replace("/login");
}

function FeatureOff({ home }: { home: string }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-20 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-subtle text-muted">
        <Lock className="h-5 w-5" />
      </div>
      <h1 className="text-lg font-semibold">Fonctionnalité désactivée</h1>
      <p className="mt-1.5 text-sm text-muted">Cette section n'est pas disponible pour le moment. Contactez l'administration si vous en avez besoin.</p>
      <Link href={home} className="mt-5 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90">
        Retour à l'accueil
      </Link>
    </div>
  );
}

export function UserMenu({ user, close, logout }: { user: ShellUser; close: () => void; logout: () => void }) {
  const { dark, toggle } = useTheme();
  const router = useRouter();
  return (
    <div>
      <div className="px-2.5 py-2">
        <div className="text-sm font-medium">{user.full_name}</div>
        <div className="text-xs text-muted">{ROLE_LABEL[user.role]}</div>
      </div>
      <MenuSeparator />
      <MenuItem icon={<UserCircle2 />} onClick={() => (close(), router.push("/profile"))}>
        Mon profil
      </MenuItem>
      <MenuItem icon={dark ? <Sun /> : <Moon />} onClick={toggle}>
        {dark ? "Mode clair" : "Mode sombre"}
      </MenuItem>
      <MenuSeparator />
      <MenuItem icon={<LogOut />} danger onClick={logout}>
        Se déconnecter
      </MenuItem>
    </div>
  );
}

function LiveIndicator() {
  const { enabled, online } = useRealtimeCtx();
  return (
    <span
      title={enabled ? `Temps réel actif · ${online.size} utilisateur(s) en ligne` : "Temps réel non configuré (rafraîchissement périodique)"}
      className={cn("hidden h-9 items-center gap-1.5 rounded-lg px-2 text-xs sm:inline-flex", enabled ? "text-success-600 dark:text-success-400" : "text-faint")}
    >
      {enabled ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
      {enabled && <span className="tabular">{online.size}</span>}
    </span>
  );
}

export function NotificationsBell({ userId, count, onOpenAll }: { userId: string; count: number; onOpenAll: () => void }) {
  const [open, setOpen] = useState(false);
  // La liste se recharge dès que le compteur change → toujours cohérente avec le badge
  const { data, loading, mutate } = useQuery<Notif[]>(open ? `/api/notifications?limit=12&unread_first=1&n=${count}` : null, {
    live: ["notifications"],
    when: (s) => !s.user_ids || s.user_ids.includes(userId),
  });
  const router = useRouter();
  const unread = (data || []).filter((n) => !n.read_at);
  const markAll = async () => {
    await api("/api/notifications", { body: { all: true } });
    mutate((d) => (d || []).map((n) => ({ ...n, read_at: n.read_at || new Date().toISOString() })));
  };
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      width={360}
      align="end"
      trigger={({ toggle }) => (
        <button onClick={toggle} className="relative grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-hover hover:text-fg" title="Notifications">
          <Bell className="h-[18px] w-[18px]" />
          {count > 0 && (
            <span className="absolute right-0.5 top-0.5 grid aspect-square h-[18px] w-[18px] place-items-center rounded-full bg-red-500 text-[9px] font-bold leading-none text-white ring-2 ring-surface tabular">
              {count > 9 ? "9+" : count}
            </span>
          )}
        </button>
      )}
    >
      <div className="flex items-center justify-between px-3 py-2">
        <span className="text-sm font-semibold">
          Notifications
          {count > 0 && <span className="ml-1.5 text-xs font-normal text-muted">{count} non lue(s)</span>}
        </span>
        {count > 0 && (
          <TextButton onClick={markAll} className="inline-flex items-center gap-1 text-xs text-accent hover:underline">
            Tout marquer comme lu
          </TextButton>
        )}
      </div>
      <div className="scrollbar-thin max-h-96 overflow-y-auto px-1.5 pb-1.5">
        {!data && loading ? (
          <Loader label="Chargement des notifications…" size="md" className="py-10" />
        ) : data && !data.length ? (
          <p className="px-3 py-8 text-center text-sm text-muted">Aucune notification</p>
        ) : (
          <>
            {data && !unread.length && <p className="px-3 pb-2 text-xs text-muted">Rien de nouveau — dernières notifications :</p>}
            {(data || []).map((n) => (
              <button
                key={n.id}
                onClick={() => {
                  setOpen(false);
                  if (!n.read_at) api("/api/notifications", { body: { ids: [n.id] } }).catch(() => {});
                  if (n.link) router.push(n.link);
                }}
                className={cn("mb-1.5 flex w-full gap-3 rounded-xl px-3 py-3 text-left last:mb-0 hover:bg-hover", !n.read_at && "bg-accent-soft/40")}
              >
                <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-brand-500")} />
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-sm", !n.read_at && "font-semibold")}>{n.title}</span>
                  {n.body && <span className="line-clamp-2 block text-xs text-muted">{n.body}</span>}
                  <span className="mt-0.5 block text-[11px] text-faint">{relTime(n.created_at)}</span>
                </span>
              </button>
            ))}
          </>
        )}
      </div>
      <button onClick={() => (setOpen(false), onOpenAll())} className="w-full border-t border-line px-3 py-2 text-center text-xs font-medium text-accent hover:bg-hover">
        Voir toutes les notifications
      </button>
    </Popover>
  );
}

/* ─────────────── Palette de commandes ⌘K ─────────────── */
function CommandPalette({ open, onClose, role, logout }: { open: boolean; onClose: () => void; role: Role; logout: () => void }) {
  const router = useRouter();
  const off = useDisabledFeatures();
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const { data: people } = useQuery<{ id: string; full_name: string; matricule: string | null; role: string }[]>(
    open && role !== "student" && q.length >= 2 ? `/api/users/search?q=${encodeURIComponent(q)}` : null
  );

  useEffect(() => {
    if (open) {
      setQ("");
      setIdx(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const actions = useMemo(() => {
    const nav = navFor(role).flatMap((s) => s.items.filter((i) => { const f = featureOfPath(i.href); return !(f && off.includes(f) && role !== "admin"); }).map((i) => ({ label: i.label, hint: s.title, run: () => router.push(i.href) })));
    const extra =
      role === "student"
        ? []
        : [
            { label: "Saisir des cotes", hint: "Action", run: () => router.push("/dashboard/grades") },
            { label: "Créer un test en ligne", hint: "Action", run: () => router.push("/dashboard/exams?new=1") },
            { label: "Créer un formulaire", hint: "Action", run: () => router.push("/dashboard/forms?new=1") },
            { label: "Créer un cours", hint: "Action", run: () => router.push("/dashboard/courses?new=1") },
            ...(role === "admin"
              ? [
                  { label: "Ajouter un utilisateur", hint: "Action", run: () => router.push("/dashboard/users?new=1") },
                  { label: "Importer des utilisateurs (Excel)", hint: "Action", run: () => router.push("/dashboard/users/import") },
                ]
              : []),
          ];
    return [...extra, ...nav, { label: "Se déconnecter", hint: "Compte", run: logout }];
  }, [role, router, logout, off]);

  const list = [
    ...actions.filter((a) => !q || normalize(a.label + " " + a.hint).includes(normalize(q))),
    ...(people || []).slice(0, 6).map((p) => ({
      label: p.full_name,
      hint: `${ROLE_LABEL[p.role]}${p.matricule ? ` · ${p.matricule}` : ""}`,
      run: () => router.push(p.role === "student" ? `/dashboard/students/${p.id}` : `/dashboard/users?focus=${p.id}`),
    })),
  ];

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[95] flex items-start justify-center p-4 pt-[12vh]">
      <div className="absolute inset-0 bg-slate-950/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className="card relative w-full max-w-xl animate-[var(--animate-in)] overflow-hidden">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="h-4 w-4 text-faint" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") (e.preventDefault(), setIdx((i) => Math.min(list.length - 1, i + 1)));
              if (e.key === "ArrowUp") (e.preventDefault(), setIdx((i) => Math.max(0, i - 1)));
              if (e.key === "Enter" && list[idx]) {
                list[idx].run();
                onClose();
              }
              if (e.key === "Escape") onClose();
            }}
            placeholder="Rechercher une page, une action, une personne…"
            className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-faint"
          />
          <Kbd>Échap</Kbd>
        </div>
        <div className="scrollbar-thin max-h-[50vh] overflow-y-auto p-1.5">
          {list.map((a, i) => (
            <button
              key={a.label + i}
              onMouseEnter={() => setIdx(i)}
              onClick={() => {
                a.run();
                onClose();
              }}
              className={cn("flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm", i === idx ? "bg-accent-soft text-accent" : "hover:bg-hover")}
            >
              <span>{a.label}</span>
              <span className="text-xs text-faint">{a.hint}</span>
            </button>
          ))}
          {!list.length && <p className="py-8 text-center text-sm text-muted">Aucun résultat</p>}
        </div>
      </div>
    </div>
  );
}
