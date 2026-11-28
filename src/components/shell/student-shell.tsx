"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AppWindow, BarChart3, CalendarDays, ChevronDown, ClipboardList, FolderOpen, Home, ListChecks, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/feedback";
import { Popover } from "@/components/ui/overlay";
import { ThemeToggle } from "@/components/theme-toggle";
import { LogoMark } from "@/components/logo";
import { useQuery } from "@/hooks/use-query";
import { NavigationProgress } from "./navigation-progress";
import { NotificationsBell, UserMenu, UserProvider, logoutAndLeave, type ShellUser } from "./app-shell";

const NAV: { href: string; label: string; short: string; icon: LucideIcon; exact?: boolean }[] = [
  { href: "/student", label: "Accueil", short: "Accueil", icon: Home, exact: true },
  { href: "/student/grades", label: "Mes cotes", short: "Cotes", icon: BarChart3 },
  { href: "/student/exams", label: "Tests & examens", short: "Tests", icon: ListChecks },
  { href: "/student/forms", label: "Formulaires", short: "Formulaires", icon: ClipboardList },
  { href: "/student/documents", label: "Documents", short: "Documents", icon: FolderOpen },
  { href: "/calendar", label: "Calendrier", short: "Calendrier", icon: CalendarDays },
];

/**
 * Mise en page de l'espace étudiant : pas de barre latérale,
 * une barre supérieure avec la navigation, le contenu centré dessous.
 * Rien sur les autres utilisateurs (présence, recherche de personnes…).
 */
export function StudentShell({ user, school, children }: { user: ShellUser; school: { name: string; year: string }; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: counts } = useQuery<{ notifications: number }>("/api/nav-counts", {
    live: ["notifications"],
    when: (s) => !s.user_ids || s.user_ids.includes(user.id),
  });

  useEffect(() => {
    document.getElementById("app-scroll")?.scrollTo({ top: 0 });
  }, [pathname]);

  // « Applications » n'apparaît que si au moins une application est activée pour la promotion
  const { data: apps } = useQuery<{ key: string }[]>("/api/apps", { live: ["apps"] });
  const nav = apps?.length ? [...NAV, { href: "/apps", label: "Applications", short: "Apps", icon: AppWindow }] : NAV;

  const isActive = (href: string, exact?: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(href + "/"));

  return (
    <UserProvider value={user}>
      <div className="flex h-screen flex-col overflow-hidden bg-bg">
        <NavigationProgress fixed />
        <header className="shrink-0 border-b border-line bg-surface">
          <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 lg:px-6">
            <Link href="/student" className="flex min-w-0 items-center gap-2.5">
              <LogoMark size={28} />
              <div className="hidden min-w-0 sm:block">
                <div className="truncate text-sm font-semibold leading-tight">{school.name}</div>
                {school.year && <div className="text-[11px] leading-tight text-muted">{school.year}</div>}
              </div>
            </Link>

            {/* Navigation (grand écran) */}
            <nav className="mx-auto hidden items-center gap-1 lg:flex">
              {nav.map((i) => {
                const on = isActive(i.href, i.exact);
                return (
                  <Link
                    key={i.href}
                    href={i.href}
                    className={cn(
                      "inline-flex h-9 items-center gap-2 rounded-lg px-3 text-[13.5px] transition",
                      on ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-hover hover:text-fg"
                    )}
                  >
                    <i.icon className="h-4 w-4" />
                    {i.label}
                  </Link>
                );
              })}
            </nav>

            <div className="ml-auto flex items-center gap-1 lg:ml-0">
              <ThemeToggle />
              <NotificationsBell userId={user.id} count={counts?.notifications ?? 0} onOpenAll={() => router.push("/notifications")} />
              <Popover
                align="end"
                width={240}
                trigger={({ toggle }) => (
                  <button onClick={toggle} className="ml-1 flex items-center gap-2 rounded-full py-1 pl-1 pr-2 hover:bg-hover">
                    <Avatar name={user.full_name} src={user.avatar_url} size={32} />
                    <span className="hidden max-w-[140px] truncate text-sm font-medium md:block">{user.first_name}</span>
                    <ChevronDown className="hidden h-4 w-4 text-faint md:block" />
                  </button>
                )}
              >
                {(close) => <UserMenu user={user} close={close} logout={logoutAndLeave} />}
              </Popover>
            </div>
          </div>

          {/* Navigation (mobile / tablette) */}
          <nav className="no-scrollbar mx-auto flex max-w-6xl gap-1 overflow-x-auto px-3 pb-2 lg:hidden">
            {nav.map((i) => {
              const on = isActive(i.href, i.exact);
              return (
                <Link
                  key={i.href}
                  href={i.href}
                  className={cn(
                    "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] transition",
                    on ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-hover hover:text-fg"
                  )}
                >
                  <i.icon className="h-4 w-4" />
                  {i.short}
                </Link>
              );
            })}
          </nav>
        </header>

        <div id="app-scroll" className="scrollbar-thin min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          <main className="mx-auto w-full max-w-6xl px-4 py-6 lg:px-6 lg:py-8">{children}</main>
        </div>
      </div>
    </UserProvider>
  );
}
