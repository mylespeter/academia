"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink, GraduationCap, Search } from "lucide-react";
import { PageHeader, Card } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/form";
import { EmptyState, PageLoader } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { AppIcon } from "@/components/apps/app-icon";
import { useQuery } from "@/hooks/use-query";
import { api } from "@/lib/client";
import { cn, normalize, relTime } from "@/lib/utils";
import type { AppDef } from "@/lib/apps";

type Access = { app_key: string; promotion: string; enabled: boolean; updated_at: string };
type Payload = { apps: AppDef[]; promotions: { promotion: string; students: number }[]; access: Access[] };

/** Activation des applications par promotion (admin). */
export default function AppsAdminPage() {
  const toast = useToast();
  const { data, mutate, refetch } = useQuery<Payload>("/api/apps/access", { live: ["apps", "users"] });
  const [q, setQ] = useState("");

  const map = useMemo(() => new Map((data?.access || []).map((a) => [`${a.app_key}:${a.promotion}`, a])), [data]);
  const promos = (data?.promotions || []).filter((p) => !q || normalize(p.promotion).includes(normalize(q)));

  const set = async (app: string, promotions: string[], enabled: boolean) => {
    mutate((d) => {
      if (!d) return d;
      const rest = d.access.filter((a) => !(a.app_key === app && promotions.includes(a.promotion)));
      return { ...d, access: [...rest, ...promotions.map((p) => ({ app_key: app, promotion: p, enabled, updated_at: new Date().toISOString() }))] };
    });
    try {
      await api("/api/apps/access", { method: "PUT", body: { app_key: app, promotions, enabled } });
      toast.success(enabled ? "Application activée" : "Application désactivée", promotions.length > 1 ? `${promotions.length} promotions` : promotions[0]);
    } catch (e) {
      toast.error((e as Error).message);
      refetch();
    }
  };

  if (!data) return <PageLoader label="Chargement des applications…" />;

  return (
    <>
      <PageHeader title="Applications" description="Activez chaque application pour les promotions de votre choix. Les étudiants voient les changements immédiatement." />
      {!data.promotions.length ? (
        <Card>
          <EmptyState
            icon={<GraduationCap className="h-5 w-5" />}
            title="Aucune promotion"
            description="Renseignez la promotion des étudiants (fiche utilisateur ou import Excel) pour pouvoir activer des applications."
          />
        </Card>
      ) : (
        <div className="space-y-6">
          {data.apps.map((app) => {
            const on = data.promotions.filter((p) => map.get(`${app.key}:${p.promotion}`)?.enabled);
            const students = on.reduce((a, p) => a + p.students, 0);
            return (
              <Card key={app.key} className="overflow-hidden">
                <div className="flex flex-wrap items-center gap-4 border-b border-line p-5">
                  <AppIcon app={app} />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{app.name}</div>
                    <p className="text-sm text-muted">{app.description}</p>
                    <p className="mt-1 text-xs text-faint">
                      Activée pour {on.length} / {data.promotions.length} promotion(s) · {students} étudiant(s)
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => set(app.key, data.promotions.map((p) => p.promotion), true)}>
                      Tout activer
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => set(app.key, data.promotions.map((p) => p.promotion), false)}>
                      Tout désactiver
                    </Button>
                    <Link href={`/apps/${app.key}`}>
                      <Button size="sm" variant="ghost" icon={<ExternalLink className="h-4 w-4" />}>
                        Essayer
                      </Button>
                    </Link>
                  </div>
                </div>
                {data.promotions.length > 8 && (
                  <div className="relative border-b border-line px-5 py-2">
                    <Search className="absolute left-5 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
                    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrer les promotions…" className="h-8 w-full bg-transparent pl-7 text-sm outline-none" />
                  </div>
                )}
                <ul className="grid divide-y divide-line sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
                  {promos.map((p) => {
                    const a = map.get(`${app.key}:${p.promotion}`);
                    const enabled = Boolean(a?.enabled);
                    return (
                      <li key={p.promotion} className={cn("flex items-center gap-3 px-5 py-3 sm:border-b sm:border-line", enabled && "bg-accent-soft/40")}>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium">{p.promotion}</div>
                          <div className="text-xs text-muted">
                            {p.students} étudiant(s){a ? ` · modifié ${relTime(a.updated_at)}` : ""}
                          </div>
                        </div>
                        <Switch checked={enabled} onChange={(v) => set(app.key, [p.promotion], v)} />
                      </li>
                    );
                  })}
                </ul>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
