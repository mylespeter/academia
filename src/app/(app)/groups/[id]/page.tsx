"use client";

import Link from "next/link";
import { use, useMemo, useState } from "react";
import {
  ArrowLeft,
  CalendarClock,
  CalendarPlus,
  Check,
  CircleHelp,
  ClipboardCheck,
  Clock,
  Mail,
  MapPin,
  Megaphone,
  MoreVertical,
  Pencil,
  Phone,
  Send,
  Trash2,
  Users2,
  X,
  XCircle,
} from "lucide-react";
import { Card, CardHeader } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Avatar, Badge, PageLoader } from "@/components/ui/feedback";
import { MenuItem, MenuLabel, MenuSeparator, Modal, Popover, useConfirm } from "@/components/ui/overlay";
import { useToast } from "@/components/ui/toast";
import { RoleBadge, RoleIcon, roleOf } from "@/components/groups/role-badge";
import { useQuery } from "@/hooks/use-query";
import { useRouter } from "@/lib/navigation";
import { api } from "@/lib/client";
import { invalidateAll } from "@/lib/query-cache";
import { cn, fmtTime, relTime, toLocalInput } from "@/lib/utils";
import { ROLE_LABEL, type GroupRole } from "@/lib/groups-shared";

type Member = { id: string; full_name: string; first_name: string; matricule: string | null; email: string | null; phone: string | null; avatar_url: string | null; last_seen_at: string | null };
type Meeting = {
  id: string;
  title: string;
  starts_at: string;
  duration_minutes: number;
  location: string | null;
  note: string | null;
  status: "planned" | "done" | "cancelled";
  author_name: string | null;
  my_rsvp: "yes" | "no" | "maybe" | null;
  attendance: { student_id: string; rsvp: "yes" | "no" | "maybe" | null; present: boolean | null }[];
};
type Space = {
  group: {
    id: string;
    name: string;
    grouping_id: string;
    grouping_title: string;
    course_code: string;
    course_name: string;
    course_color: string;
    leader_id: string | null;
    deputy_id: string | null;
    secretary_id: string | null;
  };
  me: { id: string; role: GroupRole | "member" | null; manager: boolean; can_post: boolean; can_meet: boolean; can_call: boolean };
  members: Member[];
  messages: { id: string; body: string; created_at: string; author_id: string | null; author_name: string | null; author_badge: GroupRole | "teacher" | null; author_avatar: string | null }[];
  meetings: Meeting[];
};

const RSVP = {
  yes: { label: "Présent", icon: Check, on: "border-success-500 bg-success-50 text-success-700 dark:bg-success-500/10 dark:text-success-400" },
  maybe: { label: "Peut-être", icon: CircleHelp, on: "border-amber-400 bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300" },
  no: { label: "Absent", icon: X, on: "border-red-400 bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-400" },
} as const;

/** Espace d'un groupe de travail : bureau, mots, rencontres et appel. Temps réel. */
export default function GroupSpacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, error, refetch, mutate } = useQuery<Space>(`/api/groups/${id}`, {
    live: ["groups", "users"],
    when: (s) => s.scope !== "groups" || !s.ids || s.ids.includes(id),
  });
  const [msg, setMsg] = useState("");
  const [sending, setSending] = useState(false);
  const [meetingForm, setMeetingForm] = useState<Meeting | "new" | null>(null);
  const [rollCall, setRollCall] = useState<Meeting | null>(null);

  const members = useMemo(() => {
    if (!data) return [];
    const order = (m: Member) => ["leader", "deputy", "secretary"].indexOf(roleOf(data.group, m.id) ?? "") + 1 || 9;
    return data.members.slice().sort((a, b) => order(a) - order(b) || a.full_name.localeCompare(b.full_name, "fr"));
  }, [data]);

  if (error && !data)
    return (
      <Card className="mx-auto mt-10 max-w-md p-8 text-center">
        <Users2 className="mx-auto h-10 w-10 text-faint" />
        <p className="mt-3 font-medium">{error}</p>
        <Button className="mt-5" onClick={() => router.back()} icon={<ArrowLeft className="h-4 w-4" />}>
          Retour
        </Button>
      </Card>
    );
  if (!data) return <PageLoader label="Chargement du groupe…" />;

  const { group: g, me } = data;
  const now = Date.now();
  const upcoming = data.meetings.filter((m) => m.status === "planned" && +new Date(m.starts_at) + m.duration_minutes * 60_000 > now);
  const past = data.meetings.filter((m) => !upcoming.includes(m));
  const isMember = me.role !== null;

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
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

  const post = async () => {
    const body = msg.trim();
    if (!body) return;
    setSending(true);
    try {
      await api(`/api/groups/${id}/messages`, { body: { body } });
      setMsg("");
      refetch();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  const rsvp = (m: Meeting, v: "yes" | "no" | "maybe") => {
    mutate((d) => d && { ...d, meetings: d.meetings.map((x) => (x.id === m.id ? { ...x, my_rsvp: v } : x)) });
    return run(() => api(`/api/groups/${id}/meetings/${m.id}`, { method: "PATCH", body: { rsvp: v } }));
  };

  const setRole = (m: Member, role: GroupRole | null) => {
    const cur = roleOf(g, m.id);
    const body: Record<string, string | null> = role ? { [`${role}_id`]: m.id } : cur && cur !== "leader" ? { [`${cur}_id`]: null } : {};
    return run(() => api(`/api/groups/${id}`, { method: "PATCH", body }), role ? `${m.first_name || m.full_name} est ${ROLE_LABEL[role].toLowerCase()}` : "Rôle retiré");
  };
  const canAssign = me.manager || me.role === "leader";

  return (
    <div className="mx-auto max-w-6xl">
      <button onClick={() => router.back()} className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
        <ArrowLeft className="h-4 w-4" /> Retour
      </button>

      {/* En-tête */}
      <Card className="overflow-hidden">
        <div className="h-1.5" style={{ background: g.course_color }} />
        <div className="flex flex-wrap items-end gap-4 p-5 sm:p-6">
          <div className="min-w-0 flex-1 basis-64">
            <div className="truncate text-xs font-medium text-muted">
              {g.course_code} · {g.course_name}
            </div>
            <div className="mt-0.5 truncate text-sm text-muted">{g.grouping_title}</div>
            <h1 className="mt-1 break-words text-2xl font-semibold tracking-tight">{g.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-muted">
              {me.role && me.role !== "member" ? <RoleBadge role={me.role} /> : me.role === "member" ? <Badge>Membre</Badge> : <Badge tone="navy">Enseignant</Badge>}
              <span>{data.members.length} membre(s)</span>
              {upcoming.length > 0 && (
                <span className="inline-flex items-center gap-1 text-accent">
                  <CalendarClock className="h-3.5 w-3.5" /> {upcoming.length} rencontre(s) à venir
                </span>
              )}
            </div>
          </div>
          {me.manager && (
            <Link href={`/dashboard/groups/${g.grouping_id}`}>
              <Button size="sm" variant="outline">
                Gérer tous les groupes
              </Button>
            </Link>
          )}
        </div>
      </Card>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          {/* Rencontres */}
          <Card>
            <CardHeader
              icon={<CalendarClock />}
              title="Rencontres"
              description={me.can_meet ? "Convoquez les membres : ils sont prévenus tout de suite." : "Convoquées par le chef de groupe."}
              action={
                me.can_meet && (
                  <Button size="sm" variant="primary" icon={<CalendarPlus className="h-4 w-4" />} onClick={() => setMeetingForm("new")}>
                    Convoquer
                  </Button>
                )
              }
            />
            {!data.meetings.length ? (
              <p className="px-5 py-10 text-center text-sm text-muted">Aucune rencontre pour l&apos;instant.</p>
            ) : (
              <div className="divide-y divide-line">
                {[...upcoming.slice().sort((a, b) => +new Date(a.starts_at) - +new Date(b.starts_at)), ...past].map((m) => {
                  const d = new Date(m.starts_at);
                  const isUpcoming = upcoming.includes(m);
                  const yes = m.attendance.filter((a) => a.rsvp === "yes").length;
                  const no = m.attendance.filter((a) => a.rsvp === "no").length;
                  const maybe = m.attendance.filter((a) => a.rsvp === "maybe").length;
                  const present = m.attendance.filter((a) => a.present === true).length;
                  const called = m.attendance.some((a) => a.present !== null);
                  return (
                    <div key={m.id} className={cn("flex gap-4 p-4 sm:p-5", !isUpcoming && "opacity-75")}>
                      <div className={cn("flex w-14 shrink-0 flex-col items-center rounded-xl border py-2 text-center", isUpcoming ? "border-brand-300 bg-accent-soft" : "border-line bg-subtle")}>
                        <span className="text-[11px] font-medium uppercase text-muted">{d.toLocaleDateString("fr-FR", { month: "short" })}</span>
                        <span className="text-xl font-semibold leading-none tabular">{d.getDate()}</span>
                        <span className="mt-0.5 text-[11px] text-muted">{d.toLocaleDateString("fr-FR", { weekday: "short" })}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className={cn("break-words font-semibold", m.status === "cancelled" && "line-through")}>{m.title}</h4>
                              {m.status === "cancelled" && <Badge tone="red">Annulée</Badge>}
                              {m.status === "done" && <Badge tone="green">Terminée</Badge>}
                            </div>
                            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] text-muted">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3.5 w-3.5" /> {fmtTime(d)} · {m.duration_minutes >= 60 ? `${Math.floor(m.duration_minutes / 60)} h${m.duration_minutes % 60 ? ` ${m.duration_minutes % 60}` : ""}` : `${m.duration_minutes} min`}
                              </span>
                              {m.location && (
                                <span className="inline-flex min-w-0 items-center gap-1">
                                  <MapPin className="h-3.5 w-3.5 shrink-0" /> <span className="break-words">{m.location}</span>
                                </span>
                              )}
                            </div>
                          </div>
                          {(me.can_meet || (me.can_call && m.status !== "cancelled")) && (
                            <Popover
                              align="end"
                              width={220}
                              trigger={({ toggle }) => (
                                <button onClick={toggle} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-hover hover:text-fg" aria-label="Actions">
                                  <MoreVertical className="h-4 w-4" />
                                </button>
                              )}
                            >
                              {(close) => (
                                <>
                                  {me.can_call && m.status !== "cancelled" && (
                                    <MenuItem icon={<ClipboardCheck className="h-4 w-4" />} onClick={() => (close(), setRollCall(m))}>
                                      Faire l&apos;appel
                                    </MenuItem>
                                  )}
                                  {me.can_meet && m.status === "planned" && (
                                    <MenuItem icon={<Pencil className="h-4 w-4" />} onClick={() => (close(), setMeetingForm(m))}>
                                      Modifier / déplacer
                                    </MenuItem>
                                  )}
                                  {me.can_meet && m.status === "planned" && (
                                    <MenuItem
                                      icon={<XCircle className="h-4 w-4" />}
                                      onClick={async () => {
                                        close();
                                        if (await confirm({ title: "Annuler la rencontre ?", message: "Les membres seront prévenus.", confirmLabel: "Annuler la rencontre", danger: true }))
                                          await run(() => api(`/api/groups/${id}/meetings/${m.id}`, { method: "PATCH", body: { status: "cancelled", tz: Intl.DateTimeFormat().resolvedOptions().timeZone } }), "Rencontre annulée");
                                      }}
                                    >
                                      Annuler la rencontre
                                    </MenuItem>
                                  )}
                                  {me.can_meet && (
                                    <>
                                      <MenuSeparator />
                                      <MenuItem
                                        danger
                                        icon={<Trash2 className="h-4 w-4" />}
                                        onClick={async () => {
                                          close();
                                          if (await confirm({ title: "Supprimer la rencontre ?", message: "Elle disparaîtra avec les réponses et l'appel.", confirmLabel: "Supprimer", danger: true }))
                                            await run(() => api(`/api/groups/${id}/meetings/${m.id}`, { method: "DELETE" }), "Rencontre supprimée");
                                        }}
                                      >
                                        Supprimer
                                      </MenuItem>
                                    </>
                                  )}
                                </>
                              )}
                            </Popover>
                          )}
                        </div>
                        {m.note && <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-subtle px-3 py-2 text-sm">{m.note}</p>}

                        {/* Réponses */}
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          {isMember && m.status === "planned" && isUpcoming && (
                            <div className="flex flex-wrap gap-1.5">
                              {(Object.keys(RSVP) as (keyof typeof RSVP)[]).map((k) => {
                                const R = RSVP[k];
                                const on = m.my_rsvp === k;
                                return (
                                  <button
                                    key={k}
                                    onClick={() => rsvp(m, k)}
                                    className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-medium transition", on ? R.on : "border-line text-muted hover:bg-hover hover:text-fg")}
                                  >
                                    <R.icon className="h-3.5 w-3.5" /> {R.label}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                          <span className="text-xs text-muted tabular">
                            {called ? (
                              <b className="text-fg">
                                Appel : {present} / {data.members.length} présent(s)
                              </b>
                            ) : (
                              `${yes} présent(s) · ${maybe} peut-être · ${no} absent(s)`
                            )}
                          </span>
                        </div>
                        <div className="mt-1.5 text-[11px] text-faint">Convoquée par {m.author_name ?? "—"}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Mots du bureau */}
          <Card>
            <CardHeader icon={<Megaphone />} title="Mots du bureau" description="Le chef, le sous-chef et le secrétaire laissent ici un mot aux membres." />
            {me.can_post && (
              <div className="border-b border-line p-4">
                <Textarea
                  value={msg}
                  onChange={(e) => setMsg(e.target.value)}
                  placeholder="Ex. On se retrouve jeudi à la bibliothèque, apportez vos notes du TP…"
                  maxLength={2000}
                  className="min-h-[80px]"
                  onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === "Enter" && post()}
                />
                <div className="mt-2 flex items-center justify-between gap-3">
                  <span className="text-xs text-faint tabular">{msg.length} / 2000</span>
                  <Button size="sm" variant="primary" loading={sending} disabled={!msg.trim()} onClick={post} icon={<Send className="h-4 w-4" />}>
                    Publier
                  </Button>
                </div>
              </div>
            )}
            {!data.messages.length ? (
              <p className="px-5 py-10 text-center text-sm text-muted">Aucun mot pour l&apos;instant.</p>
            ) : (
              <ul className="divide-y divide-line">
                {data.messages.map((m) => (
                  <li key={m.id} className="flex gap-3 p-4">
                    <Avatar name={m.author_name ?? "?"} src={m.author_avatar} size={34} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-sm font-semibold">{m.author_name ?? "Ancien membre"}</span>
                        {m.author_badge === "teacher" ? <Badge tone="navy">Enseignant</Badge> : <RoleBadge role={m.author_badge} />}
                        <span className="text-xs text-faint">{relTime(m.created_at)}</span>
                        {(me.manager || m.author_id === me.id) && (
                          <button
                            onClick={async () => {
                              if (await confirm({ title: "Supprimer ce mot ?", confirmLabel: "Supprimer", danger: true }))
                                await run(() => api(`/api/groups/${id}/messages?id=${m.id}`, { method: "DELETE" }));
                            }}
                            className="ml-auto grid h-7 w-7 place-items-center rounded-md text-faint hover:bg-hover hover:text-red-600"
                            aria-label="Supprimer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed">{m.body}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        {/* Membres */}
        <Card className="h-fit lg:sticky lg:top-4">
          <CardHeader icon={<Users2 />} title="Membres" description={`${data.members.length} personne(s)`} />
          <ul className="divide-y divide-line">
            {members.map((m) => {
              const r = roleOf(g, m.id);
              return (
                <li key={m.id} className="flex items-center gap-3 px-4 py-2.5">
                  <Avatar name={m.full_name} src={m.avatar_url} size={34} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium">{m.full_name}</span>
                      {m.id === me.id && <span className="shrink-0 text-xs text-faint">(vous)</span>}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2">
                      {r ? <RoleBadge role={r} /> : <span className="text-xs text-muted">{m.matricule || "Membre"}</span>}
                    </div>
                  </div>
                  {m.phone && (
                    <a href={`tel:${m.phone}`} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-hover hover:text-fg" title={m.phone}>
                      <Phone className="h-4 w-4" />
                    </a>
                  )}
                  {m.email && (
                    <a href={`mailto:${m.email}`} className="hidden h-8 w-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-hover hover:text-fg sm:grid" title={m.email}>
                      <Mail className="h-4 w-4" />
                    </a>
                  )}
                  {canAssign && (me.manager || r !== "leader") && (
                    <Popover
                      align="end"
                      width={210}
                      trigger={({ toggle }) => (
                        <button onClick={toggle} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-hover hover:text-fg" aria-label="Rôle">
                          <MoreVertical className="h-4 w-4" />
                        </button>
                      )}
                    >
                      {(close) => (
                        <>
                          <MenuLabel>Rôle</MenuLabel>
                          {(me.manager ? (["leader", "deputy", "secretary"] as const) : (["deputy", "secretary"] as const)).map((k) => (
                            <MenuItem key={k} icon={<RoleIcon role={k} className="h-4 w-4" />} active={r === k} disabled={r === k || r === "leader"} onClick={() => (close(), setRole(m, k))}>
                              Nommer {ROLE_LABEL[k].toLowerCase()}
                            </MenuItem>
                          ))}
                          {r && r !== "leader" && (
                            <MenuItem icon={<X className="h-4 w-4" />} onClick={() => (close(), setRole(m, null))}>
                              Retirer le rôle
                            </MenuItem>
                          )}
                        </>
                      )}
                    </Popover>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <MeetingModal groupId={id} meeting={meetingForm} onClose={() => setMeetingForm(null)} onSaved={() => (invalidateAll(), refetch())} />
      <RollCallModal groupId={id} meeting={rollCall} members={members} group={g} onClose={() => setRollCall(null)} onSaved={() => (invalidateAll(), refetch())} />
    </div>
  );
}

/* ───────────── Convocation / modification ───────────── */

function MeetingModal({ groupId, meeting, onClose, onSaved }: { groupId: string; meeting: Meeting | "new" | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ title: "", starts_at: "", duration_minutes: 60, location: "", note: "" });
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const k = meeting === "new" ? "new" : meeting?.id ?? null;
  if (k !== key) {
    setKey(k);
    if (meeting === "new") {
      const t = new Date(Date.now() + 24 * 3600_000);
      t.setMinutes(0, 0, 0);
      setF({ title: "Réunion de groupe", starts_at: toLocalInput(t), duration_minutes: 60, location: "", note: "" });
    } else if (meeting) {
      setF({ title: meeting.title, starts_at: toLocalInput(meeting.starts_at), duration_minutes: meeting.duration_minutes, location: meeting.location || "", note: meeting.note || "" });
    }
  }

  const save = async () => {
    if (!f.title.trim() || !f.starts_at) return toast.warning("Titre et date obligatoires");
    setBusy(true);
    try {
      const body = { ...f, starts_at: new Date(f.starts_at).toISOString(), location: f.location || null, note: f.note || null, tz: Intl.DateTimeFormat().resolvedOptions().timeZone };
      if (meeting === "new") await api(`/api/groups/${groupId}/meetings`, { body });
      else if (meeting) await api(`/api/groups/${groupId}/meetings/${meeting.id}`, { method: "PATCH", body });
      toast.success(meeting === "new" ? "Rencontre convoquée" : "Rencontre modifiée", "Les membres ont été prévenus.");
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
      open={!!meeting}
      onClose={onClose}
      title={meeting === "new" ? "Convoquer une rencontre" : "Modifier la rencontre"}
      description="Tous les membres du groupe reçoivent une notification."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button variant="primary" loading={busy} onClick={save} icon={<Send className="h-4 w-4" />}>
            {meeting === "new" ? "Convoquer" : "Enregistrer"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Objet" required>
          <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={160} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_150px]">
          <Field label="Date et heure" required>
            <Input type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} className="[color-scheme:light] dark:[color-scheme:dark]" />
          </Field>
          <Field label="Durée">
            <Select value={String(f.duration_minutes)} onChange={(e) => setF({ ...f, duration_minutes: Number(e.target.value) })}>
              {[15, 30, 45, 60, 90, 120, 180, 240].map((n) => (
                <option key={n} value={n}>
                  {n < 60 ? `${n} min` : `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60}` : ""}`}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Lieu ou lien" hint="optionnel">
          <Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="Bibliothèque, salle 12, lien Meet…" maxLength={300} />
        </Field>
        <Field label="Ordre du jour" hint="optionnel">
          <Textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Ce qu'il faut préparer, apporter…" maxLength={2000} />
        </Field>
      </div>
    </Modal>
  );
}

/* ───────────── Appel ───────────── */

function RollCallModal({
  groupId,
  meeting,
  members,
  group,
  onClose,
  onSaved,
}: {
  groupId: string;
  meeting: Meeting | null;
  members: Member[];
  group: Space["group"];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [marks, setMarks] = useState<Record<string, boolean | null>>({});
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if ((meeting?.id ?? null) !== key) {
    setKey(meeting?.id ?? null);
    if (meeting) {
      const init: Record<string, boolean | null> = {};
      for (const m of members) {
        const a = meeting.attendance.find((x) => x.student_id === m.id);
        init[m.id] = a?.present ?? (a?.rsvp === "yes" ? true : a?.rsvp === "no" ? false : null);
      }
      setMarks(init);
    }
  }
  const count = Object.values(marks).filter((v) => v === true).length;

  const save = async (close: boolean) => {
    if (!meeting) return;
    setBusy(true);
    try {
      await api(`/api/groups/${groupId}/meetings/${meeting.id}`, {
        method: "PATCH",
        body: { attendance: Object.entries(marks).map(([student_id, present]) => ({ student_id, present })), ...(close ? { status: "done" } : {}) },
      });
      toast.success("Appel enregistré", `${count} présent(s) sur ${members.length}`);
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
      open={!!meeting}
      onClose={onClose}
      title="Faire l'appel"
      description={meeting ? `${meeting.title} · ${new Date(meeting.starts_at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}` : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={() => save(false)} disabled={busy}>
            Enregistrer
          </Button>
          <Button variant="primary" loading={busy} onClick={() => save(true)} icon={<ClipboardCheck className="h-4 w-4" />}>
            Enregistrer et clôturer
          </Button>
        </>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium tabular">
          {count} / {members.length} présent(s)
        </span>
        <div className="ml-auto flex gap-1.5">
          <Button size="xs" variant="outline" onClick={() => setMarks(Object.fromEntries(members.map((m) => [m.id, true])))}>
            Tous présents
          </Button>
          <Button size="xs" variant="ghost" onClick={() => setMarks(Object.fromEntries(members.map((m) => [m.id, null])))}>
            Effacer
          </Button>
        </div>
      </div>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {members.map((m) => {
          const v = marks[m.id] ?? null;
          const a = meeting?.attendance.find((x) => x.student_id === m.id);
          return (
            <li key={m.id} className="flex items-center gap-3 px-3 py-2">
              <Avatar name={m.full_name} src={m.avatar_url} size={30} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{m.full_name}</div>
                <div className="text-xs text-muted">
                  {roleOf(group, m.id) ? ROLE_LABEL[roleOf(group, m.id)!] + " · " : ""}
                  {a?.rsvp ? `a répondu « ${RSVP[a.rsvp].label.toLowerCase()} »` : "pas de réponse"}
                </div>
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  onClick={() => setMarks({ ...marks, [m.id]: v === true ? null : true })}
                  className={cn("grid h-9 w-9 place-items-center rounded-lg border transition", v === true ? "border-success-500 bg-success-600 text-white" : "border-line text-muted hover:bg-hover")}
                  aria-label="Présent"
                  title="Présent"
                >
                  <Check className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setMarks({ ...marks, [m.id]: v === false ? null : false })}
                  className={cn("grid h-9 w-9 place-items-center rounded-lg border transition", v === false ? "border-red-500 bg-red-600 text-white" : "border-line text-muted hover:bg-hover")}
                  aria-label="Absent"
                  title="Absent"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
