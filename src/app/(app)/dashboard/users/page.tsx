"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRouter } from "@/lib/navigation";
import {
  AtSign,
  BadgeCheck,
  BookOpen,
  Building2,
  CalendarClock,
  ChevronDown,
  Download,
  GraduationCap,
  Hash,
  KeyRound,
  Pencil,
  Phone,
  Plus,
  Power,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  UserCog,
  Users,
  Wifi,
} from "lucide-react";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { Kpis, PageHeader } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Avatar, Badge, OnlineBadge } from "@/components/ui/feedback";
import { MenuItem, MenuLabel, MenuSeparator, Popover } from "@/components/ui/overlay";
import { useConfirm } from "@/components/ui/overlay";
import { useToast } from "@/components/ui/toast";
import { useQuery } from "@/hooks/use-query";
import { useCourses, type UserRow } from "@/hooks/use-data";
import { useIsOnline } from "@/components/realtime-provider";
import { api } from "@/lib/client";
import { fmtDate, relTime, ROLE_LABEL } from "@/lib/utils";
import { UserDrawer } from "./user-drawer";

const roleTone = { admin: "navy", teacher: "blue", student: "green" } as const;

function UsersPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const router = useRouter();
  const params = useSearchParams();
  const isOnline = useIsOnline();
  const { data, loading, refetch } = useQuery<UserRow[]>("/api/users", { live: ["users"] });
  const { data: courses } = useCourses();
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    if (params.get("new")) {
      setEditing(null);
      setDrawer(true);
    }
    const focus = params.get("focus");
    if (focus && data) {
      const u = data.find((x) => x.id === focus);
      if (u) {
        setEditing(u);
        setDrawer(true);
      }
    }
  }, [params, data]);

  const batch = async (action: string, ids: string[], extra: Record<string, unknown> = {}, label = "Action effectuée") => {
    try {
      const r = await api<{ affected: number }>("/api/users/batch", { body: { action, ids, ...extra } });
      toast.success(label, `${r.affected} compte(s)`);
      refetch();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const stats = useMemo(() => {
    const d = data || [];
    return {
      total: d.length,
      students: d.filter((u) => u.role === "student").length,
      teachers: d.filter((u) => u.role === "teacher").length,
      online: d.filter((u) => isOnline(u.id, u.last_seen_at)).length,
    };
  }, [data, isOnline]);

  const columns: Column<UserRow>[] = useMemo(
    () => [
      {
        id: "name",
        header: "Nom complet",
        icon: <User />,
        accessor: (u) => u.full_name,
        hideable: false,
        minWidth: 240,
        cell: (u) => (
          <div className="flex items-center gap-3">
            <Avatar name={u.full_name} src={u.avatar_url} size={34} online={isOnline(u.id, u.last_seen_at)} />
            <div className="min-w-0">
              <div className="truncate font-medium">{u.full_name}</div>
              <div className="truncate text-xs text-muted">{u.role === "student" ? `@${u.username}` : u.title || `@${u.username}`}</div>
            </div>
          </div>
        ),
      },
      { id: "matricule", header: "Matricule", icon: <Hash />, accessor: (u) => u.matricule, filter: "text", cell: (u) => (u.matricule ? <span className="font-mono text-[13px]">{u.matricule}</span> : <span className="text-faint">—</span>) },
      {
        id: "email",
        header: "E-mail",
        icon: <AtSign />,
        accessor: (u) => u.email,
        filter: "text",
        minWidth: 220,
        cell: (u) => (
          <div className="min-w-0">
            <div className="truncate">{u.email || <span className="text-faint">—</span>}</div>
            {u.phone && <div className="truncate text-xs text-muted">{u.phone}</div>}
          </div>
        ),
      },
      {
        id: "role",
        header: "Rôle",
        icon: <ShieldCheck />,
        accessor: (u) => u.role,
        filter: "select",
        options: [
          { value: "student", label: "Étudiant" },
          { value: "teacher", label: "Enseignant" },
          { value: "admin", label: "Administrateur" },
        ],
        cell: (u) => <Badge tone={roleTone[u.role]}>{ROLE_LABEL[u.role]}</Badge>,
        exportValue: (u) => ROLE_LABEL[u.role],
      },
      { id: "promotion", header: "Promotion", icon: <GraduationCap />, accessor: (u) => u.promotion, filter: "select" },
      { id: "department", header: "Département", icon: <Building2 />, accessor: (u) => u.department, filter: "select" },
      {
        id: "status",
        header: "Statut",
        icon: <BadgeCheck />,
        accessor: (u) => (u.is_active ? "Actif" : "Désactivé"),
        filter: "select",
        cell: (u) => (u.is_active ? <Badge tone="green" dot>Actif</Badge> : <Badge tone="red" dot>Désactivé</Badge>),
      },
      {
        id: "online",
        header: "En ligne",
        icon: <Wifi />,
        accessor: (u) => isOnline(u.id, u.last_seen_at),
        filter: "boolean",
        cell: (u) => <OnlineBadge online={isOnline(u.id, u.last_seen_at)} lastSeen={u.last_seen_at} />,
        exportValue: (u) => (isOnline(u.id, u.last_seen_at) ? "En ligne" : "Hors ligne"),
      },
      {
        id: "last_login",
        header: "Dernière connexion",
        icon: <CalendarClock />,
        accessor: (u) => u.last_login_at,
        filter: "date",
        cell: (u) => <span className="text-muted" title={u.last_login_at || ""}>{relTime(u.last_login_at)}</span>,
      },
      {
        id: "courses",
        header: "Cours",
        icon: <BookOpen />,
        accessor: (u) => (u.role === "student" ? u.courses_count : u.teaching_count),
        filter: "number",
        align: "right",
      },
      { id: "gender", header: "Sexe", accessor: (u) => u.gender, filter: "select", hidden: true },
      { id: "phone", header: "Téléphone", icon: <Phone />, accessor: (u) => u.phone, filter: "text", hidden: true },
      { id: "username", header: "Nom d'utilisateur", accessor: (u) => u.username, filter: "text", hidden: true },
      { id: "mcp", header: "MDP à changer", accessor: (u) => u.must_change_password, filter: "boolean", hidden: true, cell: (u) => (u.must_change_password ? <Badge tone="amber">Oui</Badge> : <span className="text-faint">Non</span>) },
      { id: "created", header: "Créé le", accessor: (u) => u.created_at, filter: "date", hidden: true, cell: (u) => fmtDate(u.created_at) },
    ],
    [isOnline]
  );

  const courseMenu = (onPick: (id: string) => void, close: () => void) => (
    <div className="scrollbar-thin max-h-72 overflow-y-auto">
      {(courses || []).map((c) => (
        <MenuItem key={c.id} onClick={() => (onPick(c.id), close())}>
          <span className="font-mono text-xs text-muted">{c.code}</span> {c.name}
        </MenuItem>
      ))}
      {!courses ? <p className="p-3 text-xs text-muted">Chargement…</p> : !courses.length && <p className="p-3 text-xs text-muted">Aucun cours</p>}
    </div>
  );

  return (
    <>
      <PageHeader
        title="Utilisateurs"
        count={stats.total}
        description="Gérez les comptes étudiants, enseignants et administrateurs."
        actions={
          <>
            <Link href="/dashboard/users/import">
              <Button size="sm" icon={<Upload className="h-4 w-4" />}>
                Importer Excel
              </Button>
            </Link>
          </>
        }
      />
      <Kpis
        loading={!data}
        className="mb-6"
        items={[
          { label: "Comptes", value: stats.total, icon: <Users /> },
          { label: "Étudiants", value: stats.students, icon: <GraduationCap /> },
          { label: "Enseignants", value: stats.teachers, icon: <UserCog /> },
          { label: "En ligne maintenant", value: stats.online, icon: <Wifi />, tone: "green", hint: "Présence en temps réel" },
        ]}
      />

      <DataTable
        id="users"
        data={data}
        loading={loading}
        columns={columns}
        rowKey={(u) => u.id}
        quickFilters={["role", "promotion", "status"]}
        exportName="utilisateurs"
        searchPlaceholder="Nom, matricule, e-mail…"
        onRowClick={(u) => {
          setEditing(u);
          setDrawer(true);
        }}
        toolbar={
          <Popover
            width={240}
            align="end"
            trigger={({ toggle }) => (
              <Button size="sm" variant="primary" onClick={toggle} icon={<Plus className="h-4 w-4" />}>
                Ajouter <ChevronDown className="h-3.5 w-3.5" />
              </Button>
            )}
          >
            {(close) => (
              <>
                <MenuItem icon={<User />} onClick={() => (setEditing(null), setDrawer(true), close())}>
                  Ajouter manuellement
                </MenuItem>
                <MenuItem icon={<Upload />} onClick={() => (router.push("/dashboard/users/import"), close())}>
                  Importer depuis Excel
                </MenuItem>
                <MenuSeparator />
                <MenuItem icon={<Download />} onClick={async () => {
                  close();
                  const { downloadUserTemplate } = await import("@/lib/xlsx");
                  await downloadUserTemplate();
                }}>
                  Télécharger le modèle
                </MenuItem>
              </>
            )}
          </Popover>
        }
        rowActions={(u) => (
          <>
            <Button
              size="xs"
              variant="outline"
              icon={<Pencil className="h-3.5 w-3.5" />}
              onClick={() => {
                setEditing(u);
                setDrawer(true);
              }}
            >
              Modifier
            </Button>
            <Button
              size="xs"
              variant="outline"
              icon={<Trash2 className="h-3.5 w-3.5" />}
              onClick={async () => {
                if (await confirm({ title: "Supprimer ce compte ?", message: `${u.full_name} et toutes ses données (cotes, réponses…) seront supprimés définitivement.`, danger: true, confirmLabel: "Supprimer" })) {
                  await api(`/api/users/${u.id}`, { method: "DELETE" }).then(() => toast.success("Compte supprimé"), (e) => toast.error(e.message));
                  refetch();
                }
              }}
            >
              Supprimer
            </Button>
          </>
        )}
        batchActions={(sel, clear) => {
          const ids = sel.map((s) => s.id);
          return (
            <>
              <Button size="sm" variant="ghost" icon={<Power className="h-4 w-4" />} onClick={() => batch("activate", ids, {}, "Comptes activés")}>
                Activer
              </Button>
              <Button size="sm" variant="ghost" onClick={() => batch("deactivate", ids, {}, "Comptes désactivés")}>
                Désactiver
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={<KeyRound className="h-4 w-4" />}
                onClick={async () => {
                  if (await confirm({ title: "Réinitialiser les mots de passe ?", message: `Les ${ids.length} compte(s) recevront le mot de passe par défaut (défini dans Paramètres) et devront le changer à la prochaine connexion.` }))
                    batch("reset_password", ids, {}, "Mots de passe réinitialisés");
                }}
              >
                MDP
              </Button>
              <Popover
                width={260}
                trigger={({ toggle }) => (
                  <Button size="sm" variant="ghost" onClick={toggle} icon={<BookOpen className="h-4 w-4" />}>
                    Cours <ChevronDown className="h-3.5 w-3.5" />
                  </Button>
                )}
              >
                {(close) => (
                  <>
                    <MenuLabel>Inscrire les étudiants à…</MenuLabel>
                    {courseMenu((cid) => batch("enroll", ids, { course_id: cid }, "Inscriptions effectuées"), close)}
                    <MenuSeparator />
                    <MenuLabel>Assigner les enseignants à…</MenuLabel>
                    {courseMenu((cid) => batch("assign_teacher", ids, { course_id: cid }, "Enseignants assignés"), close)}
                  </>
                )}
              </Popover>
              <Popover
                width={200}
                trigger={({ toggle }) => (
                  <Button size="sm" variant="ghost" onClick={toggle} icon={<ShieldCheck className="h-4 w-4" />}>
                    Rôle <ChevronDown className="h-3.5 w-3.5" />
                  </Button>
                )}
              >
                {(close) =>
                  (["student", "teacher", "admin"] as const).map((r) => (
                    <MenuItem key={r} onClick={() => (batch("set_role", ids, { role: r }, "Rôle modifié"), close())}>
                      {ROLE_LABEL[r]}
                    </MenuItem>
                  ))
                }
              </Popover>
              <Button
                size="sm"
                variant="ghost"
                icon={<GraduationCap className="h-4 w-4" />}
                onClick={() => {
                  const p = window.prompt("Nouvelle promotion pour la sélection (vide pour retirer) :");
                  if (p !== null) return batch("set_promotion", ids, { promotion: p.trim() || null }, "Promotion mise à jour");
                }}
              >
                Promotion
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-red-600 hover:text-red-700"
                icon={<Trash2 className="h-4 w-4" />}
                onClick={async () => {
                  if (await confirm({ title: `Supprimer ${ids.length} compte(s) ?`, message: "Cette action est définitive.", danger: true, confirmLabel: "Supprimer" })) {
                    await batch("delete", ids, {}, "Comptes supprimés");
                    clear();
                  }
                }}
              >
                Supprimer
              </Button>
            </>
          );
        }}
      />
      <UserDrawer open={drawer} onClose={() => { setDrawer(false); if (params.get("new") || params.get("focus")) router.replace("/dashboard/users"); }} user={editing} onSaved={refetch} />
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <UsersPage />
    </Suspense>
  );
}
