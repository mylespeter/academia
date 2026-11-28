"use client";

import Link from "next/link";
import { AppWindow, ArrowRight, Settings2 } from "lucide-react";
import { PageHeader, Card } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { EmptyState, Loader } from "@/components/ui/feedback";
import { AppIcon } from "@/components/apps/app-icon";
import { useUser } from "@/components/shell/app-shell";
import { useQuery } from "@/hooks/use-query";
import type { AppDef } from "@/lib/apps";

/** Catalogue des applications accessibles. */
export default function AppsPage() {
  const me = useUser();
  const { data, loading } = useQuery<AppDef[]>("/api/apps", { live: ["apps"] });

  return (
    <>
      <PageHeader
        title="Applications"
        description={me.role === "student" ? "Les outils mis à disposition de votre promotion." : "Toutes les applications de la plateforme (aperçu enseignant / administrateur)."}
        actions={
          me.role === "admin" && (
            <Link href="/dashboard/apps">
              <Button size="sm" icon={<Settings2 className="h-4 w-4" />}>
                Gérer l’accès par promotion
              </Button>
            </Link>
          )
        }
      />
      {loading && !data ? (
        <Loader label="Chargement des applications…" />
      ) : data && data.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((a) => (
            <Link key={a.key} href={`/apps/${a.key}`} className="group">
              <Card className="flex h-full flex-col p-5 transition hover:border-brand-300">
                <div className="flex items-start gap-4">
                  <AppIcon app={a} />
                  <div className="min-w-0">
                    <div className="font-semibold">{a.name}</div>
                    <div className="text-xs text-muted">{a.category}</div>
                  </div>
                </div>
                <p className="mt-4 flex-1 text-sm text-muted">{a.description}</p>
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-accent">
                  Ouvrir <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                </span>
              </Card>
            </Link>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={<AppWindow className="h-5 w-5" />}
            title="Aucune application disponible"
            description={me.role === "student" ? "Aucune application n’est activée pour votre promotion pour le moment." : "Le catalogue est vide."}
          />
        </Card>
      )}
    </>
  );
}
