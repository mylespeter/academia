"use client";

import Link from "next/link";
import { use, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRightLeft,
  ClipboardPen,
  CalendarClock,
  Download,
  ExternalLink,
  MessageSquareText,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
  UserMinus,
  UserPlus,
  Users2,
  X,
} from "lucide-react";
import { Card } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Field, Input, SearchInput, Select, Switch, Textarea } from "@/components/ui/form";
import { Avatar, EmptyState, PageLoader } from "@/components/ui/feedback";
import { MenuItem, MenuLabel, MenuSeparator, Modal, Popover, useConfirm } from "@/components/ui/overlay";
import { useToast } from "@/components/ui/toast";
import { useQuery } from "@/hooks/use-query";
import { useAssessments } from "@/hooks/use-data";
import { AssessmentModal } from "@/components/assessment-modal";
import { useRouter } from "@/lib/navigation";
import { api } from "@/lib/client";
import { invalidateAll } from "@/lib/query-cache";
import { fmtDateTime, fmtScore, matchesAll } from "@/lib/utils";
import { ROLE_LABEL, type GroupRole } from "@/lib/groups-shared";
import { RoleBadge, roleOf } from "@/components/groups/role-badge";

type Member = { id: string; full_name: string; matricule: string | null; email: string | null; phone: string | null; promotion: string | null; avatar_url: string | null; group_id: string };
type Group = {
  id: string;
  name: string;
  position: number;
  leader_id: string | null;
  deputy_id: string | null;
  secretary_id: string | null;
  messages: number;
  meetings: number;
  next_meeting_at: string | null;
  members: Member[];
};
type Detail = {
  grouping: { id: string; title: string; description: string | null; course_id: string; course_code: string; course_name: string; course_color: string; is_published: boolean; group_size: number; created_at: string };
  groups: Group[];
  unassigned: { id: string; full_name: string; matricule: string | null; avatar_url: string | null }[];
  /** Évaluations de groupe (cases de cote) et cotes des membres. */
  evaluations: { id: string; label: string; max_score: number; is_published: boolean; category_color: string; criteria: { id: string; label: string; max_score: number }[]; graded_count: number }[];
  scores: { assessment_id: string; student_id: string; score: number | null; is_absent: boolean }[];
};

/** Gestion d'un groupement : groupes, membres, rôles, export. */
export default function GroupingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const toast = useToast();
  const confirm = useConfirm();
  const router = useRouter();
  const { data, refetch, mutate } = useQuery<Detail>(`/api/groupings/${id}`, { live: ["groups", "courses", "users"] });
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState(false);
  const [rename, setRename] = useState<Group | null>(null);
  const [exporting, setExporting] = useState(false);
  const [evalModal, setEvalModal] = useState<string | "new" | null>(null);
  const { data: courseAssessments, refetch: refetchAssessments } = useAssessments(data?.grouping.course_id ?? null);

  const groups = useMemo(() => {
    if (!data) return [];
    if (!q.trim()) return data.groups;
    return data.groups
      .map((g) => ({ ...g, members: g.members.filter((m) => matchesAll(`${m.full_name} ${m.matricule ?? ""} ${m.email ?? ""} ${g.name}`, q)) }))
      .filter((g) => g.members.length || matchesAll(g.name, q));
  }, [data, q]);

  if (!data) return <PageLoader label="Chargement des groupes…" />;
  const gp = data.grouping;
  const total = data.groups.reduce((a, g) => a + g.members.length, 0);

  const call = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      if (ok) toast.success(ok);
      invalidateAll();
      refetch();
    } catch (e) {
      toast.error((e as Error).message);
      refetch();
    }
  };

  const setRole = (g: Group, m: Member, role: GroupRole | null) => {
    const cur = roleOf(g, m.id);
    const patch: Record<string, string | null> = {};
    if (role) patch[`${role}_id`] = m.id;
    else if (cur && cur !== "leader") patch[`${cur}_id`] = null;
    // Affichage immédiat (mêmes règles que le serveur : une personne = un rôle)
    mutate((d) =>
      d && {
        ...d,
        groups: d.groups.map((x) => {
          if (x.id !== g.id) return x;
          const n = { ...x };
          if (!role) {
            if (cur === "deputy") n.deputy_id = null;
            if (cur === "secretary") n.secretary_id = null;
            return n;
          }
          if (n.deputy_id === m.id) n.deputy_id = null;
          if (n.secretary_id === m.id) n.secretary_id = null;
          n[`${role}_id`] = m.id;
          return n;
        }),
      }
    );
    return call(() => api(`/api/groups/${g.id}`, { method: "PATCH", body: patch }), role ? `${m.full_name.split(" ")[0]} est ${ROLE_LABEL[role].toLowerCase()}` : "Rôle retiré");
  };

  const move = (to: string, studentId: string, name: string) => call(() => api(`/api/groups/${to}/members`, { body: { student_id: studentId } }), `${name} déplacé(e)`);

  const exportXlsx = async () => {
    setExporting(true);
    try {
      const { loadExcelJS, buildTable, downloadWorkbook, gridLines } = await import("@/lib/xlsx");
      const X = await loadExcelJS();
      const rows = data.groups.flatMap((g) =>
        g.members
          .slice()
          .sort((a, b) => ["leader", "deputy", "secretary", null].indexOf(roleOf(g, a.id)) - ["leader", "deputy", "secretary", null].indexOf(roleOf(g, b.id)))
          .map((m, i) => {
            const r = roleOf(g, m.id);
            const notes = data.evaluations.map((e) => {
              const x = data.scores.find((s) => s.assessment_id === e.id && s.student_id === m.id);
              return x ? (x.is_absent ? "ABS" : x.score) : null;
            });
            const sum = notes.reduce<number>((t, v) => t + (typeof v === "number" ? Number(v) : 0), 0);
            return [g.name, i + 1, r ? ROLE_LABEL[r] : "Membre", m.matricule, m.full_name, m.email, m.phone, m.promotion, ...notes, ...(data.evaluations.length > 1 ? [sum] : [])];
          })
      );
      const wb = buildTable(X, {
        sheet: "Groupes",
        headers: [
          "Groupe",
          "N°",
          "Rôle",
          "Matricule",
          "Nom complet",
          "E-mail",
          "Téléphone",
          "Promotion",
          ...data.evaluations.map((e) => `${e.label} /${Number(e.max_score)}`),
          ...(data.evaluations.length > 1 ? [`Total /${data.evaluations.reduce((t, e) => t + Number(e.max_score), 0)}`] : []),
        ],
        rows,
      });
      // Une feuille récapitulative : bureau de chaque groupe
      const ws = wb.addWorksheet("Bureau");
      ws.addRow(["Groupe", "Membres", "Chef", "Sous-chef", "Secrétaire"]);
      ws.getRow(1).font = { bold: true };
      for (let i = 1; i <= 5; i++) ws.getRow(1).getCell(i).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };
      const name = (g: Group, k: string | null) => g.members.find((m) => m.id === k)?.full_name ?? "";
      data.groups.forEach((g) => ws.addRow([g.name, g.members.length, name(g, g.leader_id), name(g, g.deputy_id), name(g, g.secretary_id)]));
      ws.columns.forEach((c, i) => (c.width = i === 1 ? 10 : 30));
      gridLines(ws, 1, data.groups.length + 1, 5);
      await downloadWorkbook(wb, `Groupes - ${gp.course_code} - ${gp.title}`.replace(/[\\/:*?"<>|]/g, "-"));
    } catch (e) {
      toast.error("Export impossible", (e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <Link href="/dashboard/groups" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
        <ArrowLeft className="h-4 w-4" /> Groupes de travail
      </Link>

      {/* En-tête */}
      <Card className="mb-5 overflow-hidden">
        <div className="h-1.5" style={{ background: gp.course_color }} />
        <div className="flex flex-wrap items-start gap-4 p-5">
          <div className="min-w-0 flex-1 basis-64">
            <div className="text-xs font-medium text-muted">
              {gp.course_code} · {gp.course_name}
            </div>
            <h1 className="mt-1 break-words text-xl font-semibold tracking-tight sm:text-2xl">{gp.title}</h1>
            {gp.description && <p className="mt-1.5 whitespace-pre-wrap text-sm text-muted">{gp.description}</p>}
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
              <span>
                <b className="text-fg tabular">{data.groups.length}</b> groupes
              </span>
              <span>
                <b className="text-fg tabular">{total}</b> étudiants répartis
              </span>
              {data.unassigned.length > 0 && (
                <span className="text-amber-600">
                  <b className="tabular">{data.unassigned.length}</b> non réparti(s)
                </span>
              )}
            </div>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="mr-1">
              <Switch
                checked={gp.is_published}
                onChange={(v) => {
                  mutate((d) => d && { ...d, grouping: { ...d.grouping, is_published: v } });
                  return call(() => api(`/api/groupings/${id}`, { method: "PATCH", body: { is_published: v } }), v ? "Visible par les étudiants" : "Masqué aux étudiants");
                }}
                label="Visible"
                size="sm"
              />
            </div>
            <Button size="sm" variant="outline" loading={exporting} onClick={exportXlsx} icon={<Download className="h-4 w-4" />}>
              Exporter
            </Button>
            <Button size="sm" variant="outline" onClick={() => setEdit(true)} icon={<Pencil className="h-4 w-4" />}>
              Modifier
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-red-600 hover:text-red-700"
              icon={<Trash2 className="h-4 w-4" />}
              onClick={async () => {
                if (!(await confirm({ title: "Supprimer ce groupement ?", message: "Les groupes, mots du bureau et rencontres seront supprimés définitivement.", danger: true, confirmLabel: "Supprimer" }))) return;
                await call(() => api(`/api/groupings/${id}`, { method: "DELETE" }), "Groupement supprimé");
                router.push("/dashboard/groups");
              }}
            >
              Supprimer
            </Button>
          </div>
        </div>
      </Card>

      {/* Évaluations du groupe + totaux */}
      <Card className="mb-5">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3.5">
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold">Évaluations du groupe</h2>
            <p className="text-xs text-muted">Chaque évaluation a ses cases de cote ; elle compte aussi dans les cotes du cours.</p>
          </div>
          <Button size="sm" variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setEvalModal("new")}>
            Nouvelle évaluation
          </Button>
        </div>
        {!data.evaluations.length ? (
          <p className="px-5 py-8 text-center text-sm text-muted">Aucune évaluation pour ces groupes. Créez-en une avec ses cases (Question 1, Question 2…).</p>
        ) : (
          <>
            <ul className="divide-y divide-line">
              {data.evaluations.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: e.category_color }} />
                  <div className="min-w-0 flex-1 basis-48">
                    <div className="truncate text-sm font-medium">{e.label}</div>
                    <div className="truncate text-xs text-muted">
                      {e.criteria.length >= 2 ? e.criteria.map((c) => `${c.label} /${Number(c.max_score)}`).join(" · ") : "Une seule case"} · total /{Number(e.max_score)} · {e.graded_count}/{total} coté(s)
                    </div>
                  </div>
                  <Link href={`/dashboard/grades?course=${gp.course_id}&assessment=${e.id}&mode=group&grouping=${gp.id}`}>
                    <Button size="xs" variant="primary" icon={<ClipboardPen className="h-3.5 w-3.5" />}>
                      Coter
                    </Button>
                  </Link>
                  <Button size="xs" variant="outline" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEvalModal(e.id)}>
                    Modifier
                  </Button>
                </li>
              ))}
            </ul>
            <EvaluationTotals data={data} />
          </>
        )}
      </Card>

      {/* Non répartis */}
      {data.unassigned.length > 0 && (
        <Card className="mb-5 border-amber-300/60 p-4">
          <div className="mb-2 text-sm font-semibold">Étudiants non répartis</div>
          <p className="mb-3 text-xs text-muted">Inscrits au cours après la création des groupes, ou retirés d&apos;un groupe.</p>
          <ul className="divide-y divide-line">
            {data.unassigned.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 py-2">
                <Avatar name={s.full_name} src={s.avatar_url} size={28} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{s.full_name}</div>
                  <div className="text-xs text-muted">{s.matricule || "—"}</div>
                </div>
                <div className="w-full sm:w-56">
                  <Select size="sm" value="" placeholder="Ajouter à un groupe…" onChange={(e) => e.target.value && move(e.target.value, s.id, s.full_name)}>
                    <option value="">Ajouter à…</option>
                    {data.groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.members.length})
                      </option>
                    ))}
                  </Select>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="mb-4 max-w-md">
        <SearchInput value={q} onChange={setQ} placeholder="Chercher un étudiant ou un groupe…" />
      </div>

      {!groups.length ? (
        <Card>
          <EmptyState icon={<Users2 className="h-5 w-5" />} title="Aucun résultat" description="Essayez un autre nom ou matricule." />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {groups.map((g) => (
            <Card key={g.id} className="flex flex-col overflow-hidden">
              <div className="flex items-center gap-2 border-b border-line px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <h3 className="truncate text-[15px] font-semibold">{g.name}</h3>
                    <button onClick={() => setRename(g)} className="grid h-6 w-6 shrink-0 place-items-center rounded text-faint hover:bg-hover hover:text-fg" title="Renommer">
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted">
                    <span>{data.groups.find((x) => x.id === g.id)?.members.length} membre(s)</span>
                    {g.messages > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <MessageSquareText className="h-3 w-3" /> {g.messages}
                      </span>
                    )}
                    {g.next_meeting_at && (
                      <span className="inline-flex items-center gap-1 text-accent">
                        <CalendarClock className="h-3 w-3" /> {fmtDateTime(g.next_meeting_at)}
                      </span>
                    )}
                  </div>
                </div>
                <Link href={`/groups/${g.id}`}>
                  <Button size="xs" variant="outline" icon={<ExternalLink className="h-3.5 w-3.5" />}>
                    Espace
                  </Button>
                </Link>
              </div>
              <ul className="flex-1 divide-y divide-line">
                {g.members.map((m) => {
                  const r = roleOf(g, m.id);
                  return (
                    <li key={m.id} className="flex items-center gap-2.5 px-4 py-2">
                      <Avatar name={m.full_name} src={m.avatar_url} size={30} />
                      <Link href={`/dashboard/students/${m.id}`} className="min-w-0 flex-1 hover:underline">
                        <div className="truncate text-sm font-medium">{m.full_name}</div>
                        <div className="truncate text-xs text-muted">{m.matricule || m.email || "—"}</div>
                      </Link>
                      <RoleBadge role={r} />
                      <Popover
                        align="end"
                        width={240}
                        trigger={({ toggle }) => (
                          <button onClick={toggle} className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted hover:bg-hover hover:text-fg" aria-label="Actions">
                            <MoreVertical className="h-4 w-4" />
                          </button>
                        )}
                      >
                        {(close) => (
                          <>
                            <MenuLabel>Rôle dans le groupe</MenuLabel>
                            {(["leader", "deputy", "secretary"] as const).map((k) => (
                              <MenuItem key={k} active={r === k} disabled={r === k || (r === "leader" && k !== "leader")} onClick={() => (close(), setRole(g, m, k))}>
                                Nommer {ROLE_LABEL[k].toLowerCase()}
                              </MenuItem>
                            ))}
                            {r && r !== "leader" && (
                              <MenuItem icon={<X className="h-4 w-4" />} onClick={() => (close(), setRole(g, m, null))}>
                                Retirer le rôle
                              </MenuItem>
                            )}
                            {data.groups.length > 1 && (
                              <>
                                <MenuSeparator />
                                <MenuLabel>Déplacer vers</MenuLabel>
                                <div className="scrollbar-thin max-h-48 overflow-y-auto">
                                  {data.groups
                                    .filter((x) => x.id !== g.id)
                                    .map((x) => (
                                      <MenuItem key={x.id} icon={<ArrowRightLeft className="h-4 w-4" />} onClick={() => (close(), move(x.id, m.id, m.full_name))}>
                                        {x.name} <span className="text-faint">({x.members.length})</span>
                                      </MenuItem>
                                    ))}
                                </div>
                              </>
                            )}
                            <MenuSeparator />
                            <MenuItem
                              danger
                              icon={<UserMinus className="h-4 w-4" />}
                              onClick={() => (close(), call(() => api(`/api/groups/${g.id}/members?student_id=${m.id}`, { method: "DELETE" }), "Retiré(e) du groupe"))}
                            >
                              Retirer du groupe
                            </MenuItem>
                          </>
                        )}
                      </Popover>
                    </li>
                  );
                })}
              </ul>
              {!g.deputy_id || !g.secretary_id ? (
                <div className="border-t border-line bg-subtle px-4 py-2 text-xs text-muted">
                  {!g.deputy_id && !g.secretary_id ? "Sous-chef et secrétaire à désigner" : !g.deputy_id ? "Sous-chef à désigner" : "Secrétaire à désigner"} (menu ⋮ d&apos;un membre)
                </div>
              ) : null}
            </Card>
          ))}
        </div>
      )}

      <AssessmentModal
        open={!!evalModal}
        onClose={() => setEvalModal(null)}
        courseId={gp.course_id}
        existing={courseAssessments || []}
        assessment={evalModal && evalModal !== "new" ? (courseAssessments || []).find((a) => a.id === evalModal) ?? null : null}
        groupingId={gp.id}
        groupingTitle={gp.title}
        onSaved={() => (refetchAssessments(), invalidateAll(), refetch())}
      />
      <EditGroupingModal open={edit} onClose={() => setEdit(false)} grouping={gp} onSaved={() => (invalidateAll(), refetch())} />
      <RenameModal group={rename} onClose={() => setRename(null)} onSaved={() => (invalidateAll(), refetch())} />
      {data.unassigned.length === 0 && total === 0 && (
        <p className="mt-6 text-center text-sm text-muted">
          <UserPlus className="mr-1 inline h-4 w-4" /> Aucun étudiant dans ce groupement.
        </p>
      )}
    </>
  );
}

function EditGroupingModal({ open, onClose, grouping, onSaved }: { open: boolean; onClose: () => void; grouping: Detail["grouping"]; onSaved: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState(grouping.title);
  const [description, setDescription] = useState(grouping.description || "");
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Modifier le groupement"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button
            variant="primary"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api(`/api/groupings/${grouping.id}`, { method: "PATCH", body: { title, description: description || null } });
                toast.success("Enregistré");
                onSaved();
                onClose();
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Titre" required>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} />
        </Field>
        <Field label="Consignes">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function RenameModal({ group, onClose, onSaved }: { group: Group | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [for_, setFor] = useState<string | null>(null);
  if (group && for_ !== group.id) {
    setFor(group.id);
    setName(group.name);
  }
  const save = async () => {
    if (!group || !name.trim()) return;
    setBusy(true);
    try {
      await api(`/api/groups/${group.id}`, { method: "PATCH", body: { name: name.trim() } });
      toast.success("Groupe renommé");
      onSaved();
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={!!group}
      onClose={onClose}
      size="sm"
      title="Renommer le groupe"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button variant="primary" loading={busy} onClick={save}>
            Renommer
          </Button>
        </>
      }
    >
      <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} onKeyDown={(e) => e.key === "Enter" && save()} autoFocus />
    </Modal>
  );
}

/** Totaux des évaluations de groupe, par membre (somme des évaluations). */
function EvaluationTotals({ data }: { data: Detail }) {
  const evs = data.evaluations;
  const maxAll = evs.reduce((t, e) => t + Number(e.max_score), 0);
  const score = (aid: string, sid: string) => data.scores.find((s) => s.assessment_id === aid && s.student_id === sid);
  return (
    <div className="border-t border-line">
      <div className="px-5 pb-1 pt-3 text-xs font-medium text-muted">Totaux par membre</div>
      <div className="scrollbar-thin max-h-[420px] overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-subtle text-left text-xs text-muted">
            <tr>
              <th className="px-5 py-2 font-medium">Groupe</th>
              <th className="px-2 py-2 font-medium">Membre</th>
              {evs.map((e) => (
                <th key={e.id} className="px-2 py-2 text-right font-medium">
                  <div className="ml-auto max-w-28 truncate" title={e.label}>
                    {e.label}
                  </div>
                  <div className="text-[10px] font-normal text-faint">/{Number(e.max_score)}</div>
                </th>
              ))}
              {evs.length > 1 && (
                <th className="px-5 py-2 text-right font-medium">
                  Total
                  <div className="text-[10px] font-normal text-faint">/{maxAll}</div>
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.groups.flatMap((g) =>
              g.members.map((m, i) => {
                const vals = evs.map((e) => score(e.id, m.id));
                const sum = vals.reduce((t, v) => t + (v && v.score !== null ? Number(v.score) : 0), 0);
                const any = vals.some((v) => v && v.score !== null);
                return (
                  <tr key={`${g.id}-${m.id}`}>
                    <td className="whitespace-nowrap px-5 py-1.5 text-xs text-muted">{i === 0 ? g.name : ""}</td>
                    <td className="max-w-[200px] truncate px-2 py-1.5">{m.full_name}</td>
                    {vals.map((v, j) => (
                      <td key={evs[j].id} className="px-2 py-1.5 text-right tabular">
                        {!v ? <span className="text-faint">—</span> : v.is_absent ? <span className="text-amber-600">ABS</span> : fmtScore(v.score)}
                      </td>
                    ))}
                    {evs.length > 1 && <td className="px-5 py-1.5 text-right font-semibold tabular">{any ? fmtScore(Math.round(sum * 100) / 100) : "—"}</td>}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
