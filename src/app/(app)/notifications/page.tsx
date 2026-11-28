"use client";

import { useRouter } from "@/lib/navigation";
import { Bell, CheckCheck, Trash2 } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { PageHeader } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/feedback";
import { useQuery } from "@/hooks/use-query";
import { useUser } from "@/components/shell/app-shell";
import { api } from "@/lib/client";
import { fmtDateTime, relTime } from "@/lib/utils";

type N = { id: string; type: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string };
const TYPE: Record<string, string> = { grade: "Cote", exam: "Test", form: "Formulaire", document: "Document", event: "Événement", info: "Info" };

export default function NotificationsPage() {
  const me = useUser();
  const router = useRouter();
  const { data, loading, refetch } = useQuery<N[]>("/api/notifications?limit=200", { live: ["notifications"], when: (s) => !s.user_ids || s.user_ids.includes(me.id) });

  const columns: Column<N>[] = [
    {
      id: "title",
      header: "Notification",
      hideable: false,
      minWidth: 320,
      accessor: (n) => n.title,
      cell: (n) => (
        <div className="flex items-start gap-3">
          <span className={n.read_at ? "mt-1.5 h-2 w-2 rounded-full bg-transparent" : "mt-1.5 h-2 w-2 rounded-full bg-brand-500"} />
          <div>
            <div className={n.read_at ? "text-sm" : "text-sm font-semibold"}>{n.title}</div>
            {n.body && <div className="text-xs text-muted">{n.body}</div>}
          </div>
        </div>
      ),
    },
    { id: "type", header: "Type", accessor: (n) => TYPE[n.type] ?? n.type, filter: "select", cell: (n) => <Badge>{TYPE[n.type] ?? n.type}</Badge> },
    { id: "status", header: "État", accessor: (n) => (n.read_at ? "Lue" : "Non lue"), filter: "select" },
    { id: "date", header: "Date", accessor: (n) => n.created_at, filter: "date", cell: (n) => <span title={fmtDateTime(n.created_at)} className="text-[13px] text-muted">{relTime(n.created_at)}</span> },
  ];

  return (
    <>
      <PageHeader
        title="Notifications"
        count={data?.filter((n) => !n.read_at).length}
        actions={
          <Button size="sm" icon={<CheckCheck className="h-4 w-4" />} onClick={() => api("/api/notifications", { body: { all: true } }).then(refetch)}>
            Tout marquer comme lu
          </Button>
        }
      />
      <DataTable
        id="notifications"
        data={data}
        loading={loading}
        columns={columns}
        rowKey={(n) => n.id}
        quickFilters={["type", "status"]}
        exportName="notifications"
        emptyIcon={<Bell className="h-5 w-5" />}
        emptyTitle="Aucune notification"
        onRowClick={(n) => {
          if (!n.read_at) api("/api/notifications", { body: { ids: [n.id] } }).then(refetch);
          if (n.link) router.push(n.link);
        }}
        batchActions={(sel, clear) => (
          <>
            <Button size="sm" variant="ghost" icon={<CheckCheck className="h-4 w-4" />} onClick={() => api("/api/notifications", { body: { ids: sel.map((s) => s.id) } }).then(() => (clear(), refetch()))}>
              Marquer lues
            </Button>
            <Button size="sm" variant="ghost" className="text-red-600" icon={<Trash2 className="h-4 w-4" />} onClick={() => api("/api/notifications", { body: { delete: sel.map((s) => s.id) } }).then(() => (clear(), refetch()))}>
              Supprimer
            </Button>
          </>
        )}
      />
    </>
  );
}
