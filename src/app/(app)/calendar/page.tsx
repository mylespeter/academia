"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlarmClock, BookOpen, CalendarDays, ChevronLeft, ChevronRight, Clock, ExternalLink, MapPin, Pencil, Plus, Search, Trash2, User } from "lucide-react";
import { Card, PageHeader } from "@/components/ui/layout";
import { Tabs } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Switch, Textarea, SearchInput } from "@/components/ui/form";
import { Badge, Spinner } from "@/components/ui/feedback";
import { Modal, Popover, useConfirm } from "@/components/ui/overlay";
import { useToast } from "@/components/ui/toast";
import { useQuery } from "@/hooks/use-query";
import { useCourses } from "@/hooks/use-data";
import { useUser } from "@/components/shell/app-shell";
import { api } from "@/lib/client";
import { cn, normalize, toLocalInput } from "@/lib/utils";

type Ev = {
  id: string;
  title: string;
  description?: string | null;
  location?: string | null;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  color: string | null;
  course_color?: string | null;
  type: "class" | "exam" | "deadline" | "meeting" | "holiday" | "other";
  course_id: string | null;
  course_code?: string | null;
  course_name?: string | null;
  audience?: string;
  reminder_minutes?: number | null;
  author_name?: string | null;
  source: "event" | "exam" | "form";
  link?: string;
  editable: boolean;
};

const TYPE_LABEL: Record<Ev["type"], string> = { class: "Cours", exam: "Examen", deadline: "Échéance", meeting: "Réunion", holiday: "Congé", other: "Autre" };
const TYPE_COLOR: Record<Ev["type"], string> = { class: "#2563eb", exam: "#7c3aed", deadline: "#ea580c", meeting: "#059669", holiday: "#db2777", other: "#475569" };
const HOUR_H = 56; // px par heure
const DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const startOfWeek = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7));
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("fr-FR", o);
const time = (d: Date | string) => new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const colorOf = (e: Ev) => e.color || e.course_color || TYPE_COLOR[e.type];

export default function CalendarPage() {
  const me = useUser();
  const staff = me.role !== "student";
  const toast = useToast();
  const confirm = useConfirm();
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [view, setView] = useState<"week" | "month" | "day">("week");
  // Téléphone : vue « jour » par défaut (7 colonnes illisibles sur un petit écran)
  useEffect(() => {
    if (window.matchMedia("(max-width: 640px)").matches) setView("day");
  }, []);
  const [filter, setFilter] = useState<"all" | "class" | "exam" | "deadline">("all");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Ev | null>(null);
  const [modal, setModal] = useState<{ open: boolean; ev?: Ev | null; start?: Date }>({ open: false });
  const [now, setNow] = useState(new Date());
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const range = useMemo(() => {
    if (view === "day") return { from: cursor, to: addDays(cursor, 1) };
    if (view === "week") {
      const s = startOfWeek(cursor);
      return { from: s, to: addDays(s, 7) };
    }
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const s = startOfWeek(first);
    return { from: s, to: addDays(s, 42) };
  }, [cursor, view]);

  // On charge large (mois entier + marge) pour le mini-calendrier
  const fetchFrom = addDays(new Date(cursor.getFullYear(), cursor.getMonth(), 1), -7);
  const fetchTo = addDays(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1), 14);
  const from = fetchFrom < range.from ? fetchFrom : range.from;
  const to = fetchTo > range.to ? fetchTo : range.to;
  const { data, refetch } = useQuery<Ev[]>(`/api/events?from=${from.toISOString()}&to=${to.toISOString()}`, { live: ["events", "exams", "forms"] });

  const events = useMemo(
    () =>
      (data || []).filter((e) => {
        if (filter !== "all" && (filter === "class" ? !["class", "meeting", "other", "holiday"].includes(e.type) : e.type !== filter)) return false;
        if (q && !normalize(`${e.title} ${e.course_code ?? ""} ${e.location ?? ""}`).includes(normalize(q))) return false;
        return true;
      }),
    [data, filter, q]
  );

  useEffect(() => {
    if (view !== "month" && scroller.current) scroller.current.scrollTop = HOUR_H * 7.5;
  }, [view]);

  const move = (dir: -1 | 1) => {
    if (view === "day") setCursor((c) => addDays(c, dir));
    else if (view === "week") setCursor((c) => addDays(c, 7 * dir));
    else setCursor((c) => new Date(c.getFullYear(), c.getMonth() + dir, 1));
  };

  const days = view === "day" ? [cursor] : view === "week" ? Array.from({ length: 7 }, (_, i) => addDays(range.from, i)) : [];
  const dayEvents = (d: Date) => events.filter((e) => new Date(e.starts_at) < addDays(d, 1) && new Date(e.ends_at) > d);
  const counts = { all: data?.length ?? 0, class: (data || []).filter((e) => ["class", "meeting", "other", "holiday"].includes(e.type)).length, exam: (data || []).filter((e) => e.type === "exam").length, deadline: (data || []).filter((e) => e.type === "deadline").length };

  return (
    <>
      <PageHeader
        title={
          <span className="inline-flex items-center gap-3">
            Calendrier
            {!data && <Spinner size="md" label="Chargement des événements" />}
          </span>
        }
        actions={
          <Tabs
            variant="segmented"
            value={filter}
            onChange={setFilter}
            items={[
              { value: "all", label: "Tout", count: counts.all },
              { value: "class", label: "Cours & réunions", count: counts.class },
              { value: "exam", label: "Examens", count: counts.exam },
              { value: "deadline", label: "Échéances", count: counts.deadline },
            ]}
          />
        }
      />
      <Card className="flex flex-col overflow-hidden lg:h-[calc(100vh-208px)] lg:min-h-[520px]">
        {/* ── En-tête ── */}
        <div className="flex flex-wrap items-center gap-4 border-b border-line p-4">
          <div className="overflow-hidden rounded-xl border border-line text-center">
            <div className="bg-brand-600 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white">{fmt(cursor, { month: "short" }).replace(".", "")}</div>
            <div className="px-3 py-1 text-xl font-semibold tabular">{cursor.getDate()}</div>
          </div>
          <div>
            <div className="text-lg font-semibold capitalize">{fmt(cursor, { day: "numeric", month: "long", year: "numeric" })}</div>
            <div className="text-sm capitalize text-muted">{fmt(cursor, { weekday: "long" })}</div>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Popover
              width={260}
              align="end"
              trigger={({ toggle }) => (
                <button onClick={toggle} className={cn("grid h-9 w-9 place-items-center rounded-full border border-line hover:bg-hover", q && "border-brand-400 text-accent")}>
                  <Search className="h-4 w-4" />
                </button>
              )}
            >
              <div className="p-1">
                <SearchInput value={q} onChange={setQ} placeholder="Filtrer les événements…" autoFocus />
              </div>
            </Popover>
            <div className="flex items-center rounded-lg border border-line">
              <button onClick={() => move(-1)} className="grid h-9 w-9 place-items-center text-muted hover:text-fg">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button onClick={() => setCursor(startOfDay(new Date()))} className="h-9 border-x border-line px-4 text-sm font-medium hover:bg-hover">
                Aujourd&apos;hui
              </button>
              <button onClick={() => move(1)} className="grid h-9 w-9 place-items-center text-muted hover:text-fg">
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <div className="w-40">
              <Select value={view} onChange={(e) => setView(e.target.value as typeof view)}>
                <option value="week">Vue semaine</option>
                <option value="month">Vue mois</option>
                <option value="day">Vue jour</option>
              </Select>
            </div>
            {staff && (
              <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setModal({ open: true, start: new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), 9) })}>
                Ajouter un événement
              </Button>
            )}
          </div>
        </div>

        <div className="grid min-h-0 flex-1 lg:grid-cols-[300px_minmax(0,1fr)]">
          {/* ── Colonne gauche (défile sans barre visible si besoin) ── */}
          <aside className="no-scrollbar min-h-0 border-b border-line lg:overflow-y-auto lg:border-b-0 lg:border-r">
            <MiniMonth cursor={cursor} onPick={(d) => setCursor(d)} events={data || []} />
            <div className="border-t border-line p-5">
              {selected ? (
                <EventDetail
                  ev={selected}
                  onEdit={() => setModal({ open: true, ev: selected })}
                  onDelete={async () => {
                    if (!(await confirm({ title: "Supprimer cet événement ?", message: selected.title, danger: true, confirmLabel: "Supprimer" }))) return;
                    await api(`/api/events/${selected.id}`, { method: "DELETE" }).then(() => toast.success("Événement supprimé"), (e) => toast.error(e.message));
                    setSelected(null);
                    refetch();
                  }}
                />
              ) : (
                <UpcomingList events={events.filter((e) => new Date(e.ends_at) > now).sort((a, b) => +new Date(a.starts_at) - +new Date(b.starts_at)).slice(0, 5)} onPick={setSelected} />
              )}
            </div>
          </aside>

          {/* ── Grille ── */}
          {view === "month" ? (
            <MonthGrid cursor={cursor} from={range.from} events={events} onPick={setSelected} onDay={(d) => (setCursor(d), setView("day"))} />
          ) : (
            /* Un seul conteneur qui défile (les heures) : l'en-tête des jours est collé en haut
               à l'intérieur, donc les colonnes restent parfaitement alignées avec la grille. */
            <div ref={scroller} className="scrollbar-thin relative h-[560px] min-h-0 min-w-0 overflow-y-auto lg:h-auto">
              <div className="sticky top-0 z-30 border-b border-line bg-surface">
                <div className="flex">
                  <div className="w-16 shrink-0" />
                  {days.map((d) => {
                    const today = sameDay(d, now);
                    const sel = sameDay(d, cursor);
                    return (
                      <button key={d.toISOString()} onClick={() => setCursor(d)} className={cn("min-w-0 flex-1 border-l border-line py-3 text-center", sel && "bg-subtle")}>
                        <div className={cn("truncate text-[13px]", today ? "font-semibold text-accent" : "text-muted")}>{DAYS[(d.getDay() + 6) % 7]}</div>
                        <div className={cn("text-xs", today ? "font-semibold text-accent" : "text-faint")}>{fmt(d, { day: "numeric", month: "short" })}</div>
                      </button>
                    );
                  })}
                </div>
                {/* Journée entière */}
                {days.some((d) => dayEvents(d).some((e) => e.all_day)) && (
                  <div className="flex border-t border-line">
                    <div className="w-16 shrink-0 py-1 pr-2 text-right text-[10px] text-faint">journée</div>
                    {days.map((d) => (
                      <div key={d.toISOString()} className="min-w-0 flex-1 space-y-1 border-l border-line p-1">
                        {dayEvents(d)
                          .filter((e) => e.all_day)
                          .map((e) => (
                            <button key={e.id} onClick={() => setSelected(e)} className="block w-full truncate rounded-md px-2 py-0.5 text-left text-[11px] font-medium" style={{ background: `${colorOf(e)}1f`, color: colorOf(e) }}>
                              {e.title}
                            </button>
                          ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="relative flex" style={{ height: HOUR_H * 24 }}>
                <div className="w-16 shrink-0">
                  {Array.from({ length: 24 }, (_, h) => (
                    <div key={h} className="relative text-right text-[11px] text-faint tabular" style={{ height: HOUR_H }}>
                      {h > 0 && <span className="absolute -top-2 right-2 bg-surface px-0.5 leading-4">{`${String(h).padStart(2, "0")}:00`}</span>}
                    </div>
                  ))}
                </div>
                {days.map((d) => (
                  <DayColumn
                    key={d.toISOString()}
                    day={d}
                    events={dayEvents(d).filter((e) => !e.all_day)}
                    selected={selected?.id}
                    highlight={sameDay(d, cursor)}
                    onPick={setSelected}
                    onSlot={staff ? (start) => setModal({ open: true, start }) : undefined}
                  />
                ))}
                {/* Ligne de l'heure actuelle */}
                {days.some((d) => sameDay(d, now)) && (
                  <div className="pointer-events-none absolute left-0 right-0 z-20 flex items-center" style={{ top: (now.getHours() + now.getMinutes() / 60) * HOUR_H }}>
                    <span className="ml-1 w-14 rounded-md bg-fg py-0.5 text-center text-[10px] font-semibold text-surface tabular">{time(now)}</span>
                    <div className="h-[1.5px] flex-1 bg-fg" />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </Card>
      <EventModal
        open={modal.open}
        ev={modal.ev}
        start={modal.start}
        onClose={() => setModal({ open: false })}
        onSaved={() => {
          refetch();
          setSelected(null);
        }}
      />
    </>
  );
}

/* ── Colonne d'un jour avec placement des chevauchements ── */
function DayColumn({ day, events, selected, highlight, onPick, onSlot }: { day: Date; events: Ev[]; selected?: string; highlight: boolean; onPick: (e: Ev) => void; onSlot?: (d: Date) => void }) {
  const placed = useMemo(() => {
    const sorted = [...events].sort((a, b) => +new Date(a.starts_at) - +new Date(b.starts_at));
    const cols: number[] = []; // fin (ms) de chaque colonne
    const out: { e: Ev; col: number; top: number; height: number }[] = [];
    const dayStart = +day;
    for (const e of sorted) {
      const s = Math.max(+new Date(e.starts_at), dayStart);
      const en = Math.min(+new Date(e.ends_at), dayStart + 864e5);
      let col = cols.findIndex((end) => end <= s);
      if (col < 0) {
        col = cols.length;
        cols.push(en);
      } else cols[col] = en;
      out.push({ e, col, top: ((s - dayStart) / 36e5) * HOUR_H, height: Math.max(26, ((en - s) / 36e5) * HOUR_H - 3) });
    }
    return { out, n: Math.max(1, cols.length) };
  }, [events, day]);

  return (
    <div
      className={cn("relative flex-1 border-l border-line", highlight && "bg-subtle/70")}
      onDoubleClick={(ev) => {
        if (!onSlot) return;
        const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
        const h = Math.floor(((ev.clientY - r.top) / HOUR_H) * 2) / 2;
        onSlot(new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(h), (h % 1) * 60));
      }}
      title={onSlot ? "Double-cliquez pour créer un événement" : undefined}
    >
      {Array.from({ length: 24 }, (_, h) => (
        <div key={h} className="border-b border-line/60" style={{ height: HOUR_H }} />
      ))}
      {placed.out.map(({ e, col, top, height }) => {
        const c = colorOf(e);
        const w = 100 / placed.n;
        return (
          <button
            key={e.id}
            onClick={(x) => (x.stopPropagation(), onPick(e))}
            className={cn("absolute z-10 overflow-hidden rounded-lg border bg-surface px-2 py-1 text-left transition hover:z-20", selected === e.id && "ring-2 ring-offset-1 ring-offset-surface")}
            style={{ top, height, left: `calc(${col * w}% + 3px)`, width: `calc(${w}% - 6px)`, borderColor: `${c}66`, background: `linear-gradient(${c}14, ${c}0a)`, ["--tw-ring-color" as string]: c }}
          >
            <div className="truncate text-[12px] font-semibold leading-tight" style={{ color: c }}>
              {e.title}
            </div>
            {height > 38 && (
              <div className="truncate text-[11px] tabular" style={{ color: `${c}cc` }}>
                {time(e.starts_at)} – {time(e.ends_at)}
              </div>
            )}
            {height > 60 && e.course_code && <div className="mt-0.5 truncate text-[10px] text-muted">{e.course_code}</div>}
          </button>
        );
      })}
    </div>
  );
}

function MiniMonth({ cursor, onPick, events }: { cursor: Date; onPick: (d: Date) => void; events: Ev[] }) {
  const [month, setMonth] = useState(new Date(cursor.getFullYear(), cursor.getMonth(), 1));
  useEffect(() => setMonth(new Date(cursor.getFullYear(), cursor.getMonth(), 1)), [cursor]);
  const start = startOfWeek(month);
  const today = new Date();
  const has = (d: Date) => events.some((e) => new Date(e.starts_at) < addDays(d, 1) && new Date(e.ends_at) > d);
  return (
    <div className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-hover">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="text-sm font-semibold capitalize">{fmt(month, { month: "long", year: "numeric" })}</span>
        <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-hover">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center">
        {["Lu", "Ma", "Me", "Je", "Ve", "Sa", "Di"].map((d) => (
          <span key={d} className="pb-1 text-xs font-medium text-muted">
            {d}
          </span>
        ))}
        {Array.from({ length: 42 }, (_, i) => {
          const d = addDays(start, i);
          const inMonth = d.getMonth() === month.getMonth();
          const sel = sameDay(d, cursor);
          const isToday = sameDay(d, today);
          return (
            <button
              key={i}
              onClick={() => onPick(d)}
              className={cn(
                "relative mx-auto grid h-9 w-9 place-items-center rounded-full text-sm tabular transition",
                sel ? "bg-fg font-semibold text-surface" : isToday ? "bg-hover font-semibold" : "hover:bg-hover",
                !inMonth && !sel && "text-faint"
              )}
            >
              {d.getDate()}
              {has(d) && !sel && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-brand-500" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MonthGrid({ cursor, from, events, onPick, onDay }: { cursor: Date; from: Date; events: Ev[]; onPick: (e: Ev) => void; onDay: (d: Date) => void }) {
  const today = new Date();
  return (
    <div className="no-scrollbar flex min-h-0 min-w-0 flex-col overflow-y-auto">
      <div className="grid shrink-0 grid-cols-7 border-b border-line">
        {DAYS.map((d) => (
          <div key={d} className="border-l border-line py-2 text-center text-xs font-medium text-muted first:border-l-0">
            {d}
          </div>
        ))}
      </div>
      <div className="grid flex-1 auto-rows-fr grid-cols-7">
        {Array.from({ length: 42 }, (_, i) => {
          const d = addDays(from, i);
          const list = events.filter((e) => new Date(e.starts_at) < addDays(d, 1) && new Date(e.ends_at) > d).sort((a, b) => +new Date(a.starts_at) - +new Date(b.starts_at));
          return (
            <div key={i} className={cn("min-h-[96px] overflow-hidden border-b border-l border-line p-1.5 [&:nth-child(7n+1)]:border-l-0", d.getMonth() !== cursor.getMonth() && "bg-subtle/50")}>
              <button onClick={() => onDay(d)} className={cn("mb-1 grid h-6 w-6 place-items-center rounded-full text-xs tabular", sameDay(d, today) ? "bg-brand-600 font-semibold text-white" : "text-muted hover:bg-hover")}>
                {d.getDate()}
              </button>
              <div className="space-y-0.5">
                {list.slice(0, 3).map((e) => (
                  <button key={e.id} onClick={() => onPick(e)} className="flex w-full items-center gap-1 truncate rounded px-1 py-0.5 text-left text-[11px] hover:bg-hover">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: colorOf(e) }} />
                    {!e.all_day && <span className="text-faint tabular">{time(e.starts_at)}</span>}
                    <span className="truncate font-medium">{e.title}</span>
                  </button>
                ))}
                {list.length > 3 && (
                  <button onClick={() => onDay(d)} className="px-1 text-[11px] font-medium text-accent">
                    +{list.length - 3} autre(s)
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function EventDetail({ ev, onEdit, onDelete }: { ev: Ev; onEdit: () => void; onDelete: () => void }) {
  const c = colorOf(ev);
  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-lg font-semibold leading-tight">{ev.title}</h3>
        {ev.reminder_minutes ? (
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-red-600">
            <AlarmClock className="h-3.5 w-3.5" /> {ev.reminder_minutes} min avant
          </span>
        ) : null}
      </div>
      <div className="space-y-2 text-sm text-muted">
        <div className="flex items-center gap-2 capitalize">
          <CalendarDays className="h-4 w-4" /> {fmt(new Date(ev.starts_at), { weekday: "long", day: "numeric", month: "short", year: "numeric" })}
        </div>
        {!ev.all_day && (
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4" /> {time(ev.starts_at)} – {time(ev.ends_at)}
            <span className="text-faint">({Math.round((+new Date(ev.ends_at) - +new Date(ev.starts_at)) / 60000)} min)</span>
          </div>
        )}
        {ev.location && (
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4" /> {ev.location}
          </div>
        )}
        {ev.course_code && (
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4" /> {ev.course_code} {ev.course_name && `— ${ev.course_name}`}
          </div>
        )}
        {ev.author_name && (
          <div className="flex items-center gap-2">
            <User className="h-4 w-4" /> {ev.author_name}
          </div>
        )}
      </div>
      <Badge className="!ring-0" tone="gray">
        <span className="h-2 w-2 rounded-full" style={{ background: c }} /> {TYPE_LABEL[ev.type]}
      </Badge>
      {ev.description && (
        <div>
          <div className="mb-1 text-sm font-semibold">À propos</div>
          <p className="whitespace-pre-wrap text-sm text-muted">{ev.description}</p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {ev.link && (
          <Link href={ev.link}>
            <Button size="sm" variant="primary" icon={<ExternalLink className="h-4 w-4" />}>
              Ouvrir
            </Button>
          </Link>
        )}
        {ev.editable && (
          <>
            <Button size="sm" icon={<Pencil className="h-4 w-4" />} onClick={onEdit}>
              Modifier
            </Button>
            <Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={onDelete} />
          </>
        )}
      </div>
    </div>
  );
}

function UpcomingList({ events, onPick }: { events: Ev[]; onPick: (e: Ev) => void }) {
  return (
    <div>
      <div className="mb-3 text-sm font-semibold">À venir</div>
      <div className="space-y-2">
        {events.map((e) => (
          <button key={e.id} onClick={() => onPick(e)} className="flex w-full items-start gap-3 rounded-lg p-2 text-left hover:bg-hover">
            <span className="mt-1 h-8 w-1 shrink-0 rounded-full" style={{ background: colorOf(e) }} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{e.title}</span>
              <span className="block text-xs capitalize text-muted">
                {fmt(new Date(e.starts_at), { weekday: "short", day: "numeric", month: "short" })} · {time(e.starts_at)}
              </span>
            </span>
          </button>
        ))}
        {!events.length && <p className="text-sm text-muted">Aucun événement à venir.</p>}
      </div>
    </div>
  );
}

function EventModal({ open, ev, start, onClose, onSaved }: { open: boolean; ev?: Ev | null; start?: Date; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const { data: courses } = useCourses();
  const [f, setF] = useState({ title: "", type: "class", course_id: "", audience: "all", starts_at: "", ends_at: "", all_day: false, location: "", description: "", color: "", reminder_minutes: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (ev)
      setF({
        title: ev.title,
        type: ev.type,
        course_id: ev.course_id || "",
        audience: ev.audience || "all",
        starts_at: toLocalInput(ev.starts_at),
        ends_at: toLocalInput(ev.ends_at),
        all_day: ev.all_day,
        location: ev.location || "",
        description: ev.description || "",
        color: ev.color || "",
        reminder_minutes: ev.reminder_minutes?.toString() || "",
      });
    else {
      const s = start || new Date();
      setF({ title: "", type: "class", course_id: "", audience: "all", starts_at: toLocalInput(s), ends_at: toLocalInput(new Date(+s + 3600000)), all_day: false, location: "", description: "", color: "", reminder_minutes: "10" });
    }
  }, [open, ev, start]);

  const save = async () => {
    setBusy(true);
    try {
      const body = {
        title: f.title,
        type: f.type,
        course_id: f.course_id || null,
        audience: f.course_id ? (f.audience === "staff" ? "staff" : "course") : f.audience === "course" ? "all" : f.audience,
        starts_at: new Date(f.all_day ? f.starts_at.slice(0, 10) + "T00:00" : f.starts_at).toISOString(),
        ends_at: new Date(f.all_day ? f.ends_at.slice(0, 10) + "T23:59" : f.ends_at).toISOString(),
        all_day: f.all_day,
        location: f.location || null,
        description: f.description || null,
        color: f.color || null,
        reminder_minutes: f.reminder_minutes ? Number(f.reminder_minutes) : null,
      };
      if (ev) await api(`/api/events/${ev.id}`, { method: "PATCH", body });
      else await api("/api/events", { body });
      toast.success(ev ? "Événement modifié" : "Événement créé");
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
      open={open}
      onClose={onClose}
      title={ev ? "Modifier l'événement" : "Nouvel événement"}
      size="lg"
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" loading={busy} disabled={!f.title} onClick={save}>
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Titre" className="sm:col-span-2">
          <Input autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </Field>
        <Field label="Type">
          <Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
            {Object.entries(TYPE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Cours">
          <Select value={f.course_id} onChange={(e) => setF({ ...f, course_id: e.target.value })}>
            <option value="">— Aucun —</option>
            {(courses || []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Début">
          <Input type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} />
        </Field>
        <Field label="Fin">
          <Input type="datetime-local" value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} />
        </Field>
        <Field label="Lieu">
          <Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="Auditoire, salle, lien visio…" />
        </Field>
        <Field label="Visible par">
          <Select value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}>
            {f.course_id ? <option value="course">Étudiants du cours</option> : <option value="all">Tout le monde</option>}
            <option value="staff">Enseignants uniquement</option>
          </Select>
        </Field>
        <Field label="Rappel (minutes avant)">
          <Input type="number" min={0} value={f.reminder_minutes} onChange={(e) => setF({ ...f, reminder_minutes: e.target.value })} />
        </Field>
        <Field label="Couleur">
          <div className="flex flex-wrap gap-2 pt-1">
            {["", "#2563eb", "#7c3aed", "#059669", "#ea580c", "#db2777", "#0b2a5b"].map((c) => (
              <button key={c || "auto"} onClick={() => setF({ ...f, color: c })} className={cn("h-7 w-7 rounded-full border border-line ring-offset-2 ring-offset-surface", f.color === c && "ring-2 ring-brand-500")} style={{ background: c || "conic-gradient(#2563eb,#059669,#ea580c,#2563eb)" }} title={c ? c : "Automatique"} />
            ))}
          </div>
        </Field>
        <div className="sm:col-span-2">
          <Switch checked={f.all_day} onChange={(v) => setF({ ...f, all_day: v })} label="Toute la journée" />
        </div>
        <Field label="Description" className="sm:col-span-2">
          <Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}
