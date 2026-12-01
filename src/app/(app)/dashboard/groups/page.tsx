"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CalendarClock, ChevronRight, ClipboardList, Crown, EyeOff, Plus, Shuffle, Users2, UsersRound } from "lucide-react";
import { PageHeader, Card } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Switch, Textarea } from "@/components/ui/form";
import { Badge, EmptyState, Loader } from "@/components/ui/feedback";
import { Modal } from "@/components/ui/overlay";
import { useToast } from "@/components/ui/toast";
import { useQuery } from "@/hooks/use-query";
import { useRouter } from "@/lib/navigation";
import { api } from "@/lib/client";
import { cn, relTime } from "@/lib/utils";
import { invalidateAll } from "@/lib/query-cache";
import { NAME_PRESETS, groupNames, orderPeople, parseNameList, splitIntoGroups, type GroupOrder, type GroupRemainder, type Person } from "@/lib/groups-shared";

type Grouping = {
  id: string;
  title: string;
  description: string | null;
  group_size: number;
  name_pattern: string;
  skip: number;
  is_published: boolean;
  created_at: string;
  course_id: string;
  course_code: string;
  course_name: string;
  course_color: string;
  groups: number;
  students: number;
  upcoming_meetings: number;
  author_name: string | null;
  evaluations: number;
};
type Course = { id: string; code: string; name: string; students_count: number };

export default function Page() {
  return (
    <Suspense>
      <GroupsPage />
    </Suspense>
  );
}

/** Groupes de travail : liste des groupements (enseignant / admin). */
function GroupsPage() {
  const sp = useSearchParams();
  const [courseId, setCourseId] = useState(sp.get("course") || "");
  const [open, setOpen] = useState(sp.get("new") === "1");
  const { data: courses } = useQuery<Course[]>("/api/courses", { live: ["courses"] });
  const { data, loading } = useQuery<Grouping[]>(`/api/groups${courseId ? `?course_id=${courseId}` : ""}`, { live: ["groups", "courses"] });

  return (
    <>
      <PageHeader
        title="Groupes de travail"
        count={data?.length}
        description="Répartissez automatiquement les étudiants d'un cours en groupes, désignez le bureau et suivez les rencontres."
        actions={
          <>
            <div className="w-full sm:w-64">
              <Select value={courseId} onChange={(e) => setCourseId(e.target.value)} searchable>
                <option value="">Tous les cours</option>
                {(courses || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>
              Nouveau groupement
            </Button>
          </>
        }
      />

      {!data && loading ? (
        <Loader label="Chargement des groupes…" className="py-20" />
      ) : !data?.length ? (
        <Card>
          <EmptyState
            icon={<Users2 className="h-5 w-5" />}
            title="Aucun groupe de travail"
            description="Choisissez un cours, la taille des groupes et un modèle de nom : la répartition est faite pour vous."
            action={
              <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>
                Créer des groupes
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.map((g) => (
            <Link key={g.id} href={`/dashboard/groups/${g.id}`} className="card group flex flex-col p-5 transition hover:border-brand-300 hover:shadow-sm">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: g.course_color }} />
                <span className="truncate text-xs font-medium text-muted">
                  {g.course_code} · {g.course_name}
                </span>
                {!g.is_published && (
                  <Badge tone="gray" className="ml-auto">
                    <EyeOff className="h-3 w-3" /> Masqué
                  </Badge>
                )}
              </div>
              <div className="mt-2 flex items-start gap-2">
                <h3 className="min-w-0 flex-1 break-words text-[15px] font-semibold leading-snug">{g.title}</h3>
                <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-faint transition group-hover:translate-x-0.5 group-hover:text-accent" />
              </div>
              {g.evaluations > 0 && (
                <div className="mt-1 inline-flex items-center gap-1 text-xs text-accent">
                  <ClipboardList className="h-3.5 w-3.5" /> {g.evaluations} évaluation{g.evaluations > 1 ? "s" : ""} de groupe
                </div>
              )}
              {g.description && <p className="mt-1 line-clamp-2 text-sm text-muted">{g.description}</p>}
              <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 pt-4 text-[13px] text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <Users2 className="h-4 w-4" /> <b className="text-fg tabular">{g.groups}</b> groupe{g.groups > 1 ? "s" : ""}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <UsersRound className="h-4 w-4" /> <b className="text-fg tabular">{g.students}</b> étudiant{g.students > 1 ? "s" : ""}
                </span>
                {g.upcoming_meetings > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-accent">
                    <CalendarClock className="h-4 w-4" /> {g.upcoming_meetings} rencontre{g.upcoming_meetings > 1 ? "s" : ""}
                  </span>
                )}
              </div>
              <div className="mt-3 border-t border-line pt-3 text-xs text-faint">
                Créé {relTime(g.created_at)}
                {g.author_name ? ` par ${g.author_name}` : ""}
              </div>
            </Link>
          ))}
        </div>
      )}

      <CreateGroupingModal open={open} onClose={() => setOpen(false)} courses={courses || []} defaultCourse={courseId} />
    </>
  );
}

/* ───────────────────────── Création avec aperçu en direct ───────────────────────── */

function CreateGroupingModal({
  open,
  onClose,
  courses,
  defaultCourse,
}: {
  open: boolean;
  onClose: () => void;
  courses: Course[];
  defaultCourse: string;
}) {
  const toast = useToast();
  const router = useRouter();
  const [f, setF] = useState({
    course_id: "",
    title: "",
    description: "",
    group_size: 5,
    name_pattern: "Groupe {n}",
    skip: 0,
    order_by: "name" as GroupOrder,
    remainder: "spread" as GroupRemainder,
    is_published: true,
  });
  /** Noms : modèle (balises, plages) ou liste libre. Chaque nom reste modifiable dans l'aperçu. */
  const [nameMode, setNameMode] = useState<"pattern" | "list">("pattern");
  const [nameList, setNameList] = useState("");
  const [nameEdits, setNameEdits] = useState<Record<number, string>>({});
  /** Chef choisi en cliquant sur un membre dans l'aperçu (par défaut : le premier). */
  const [leaders, setLeaders] = useState<Record<number, string>>({});
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9) + 1);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setF((x) => ({ ...x, course_id: x.course_id || defaultCourse || courses[0]?.id || "" }));
  }, [open, defaultCourse, courses]);

  const { data: people, loading } = useQuery<Person[]>(open && f.course_id ? `/api/groups/students?course_id=${f.course_id}` : null);

  const { preview, rank } = useMemo(() => {
    if (!people?.length) return { preview: [] as Person[][], rank: new Map<string, number>() };
    const ordered = orderPeople(people, f.order_by, seed);
    return {
      preview: splitIntoGroups(ordered, { size: f.group_size, skip: f.skip, remainder: f.remainder }),
      rank: new Map(ordered.map((p, i) => [p.id, i + 1])),
    };
  }, [people, f.order_by, f.group_size, f.skip, f.remainder, seed]);

  // Nouvelle composition : les chefs choisis ne valent plus
  useEffect(() => setLeaders({}), [preview]);
  const names = useMemo(() => {
    const base = nameMode === "list" ? parseNameList(nameList) : groupNames(f.name_pattern, preview.length);
    return preview.map((_, i) => (nameEdits[i] ?? base[i] ?? `Groupe ${i + 1}`).trim() || `Groupe ${i + 1}`);
  }, [nameMode, nameList, f.name_pattern, preview, nameEdits]);
  const listCount = nameMode === "list" ? parseNameList(nameList).length : 0;

  const course = courses.find((c) => c.id === f.course_id);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const stride = f.skip + 1;

  const submit = async () => {
    if (!f.course_id) return toast.warning("Choisissez un cours");
    if (!f.title.trim()) return toast.warning("Donnez un titre (ex. « TP réseaux »)");
    if (!people?.length) return toast.warning("Aucun étudiant inscrit à ce cours");
    setBusy(true);
    try {
      const r = await api<{ id: string; groups: number }>("/api/groups", {
        body: {
          ...f,
          description: f.description || null,
          seed,
          names,
          leaders: preview.map((m, i) => leaders[i] ?? m[0]?.id ?? null),
        },
      });
      toast.success(`${r.groups} groupe(s) créé(s)`, "Les étudiants ont été prévenus.");
      invalidateAll();
      onClose();
      router.push(`/dashboard/groups/${r.id}`);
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
      size="xl"
      title="Nouveau groupement"
      description="Les étudiants inscrits au cours sont répartis automatiquement. Vous pourrez ensuite déplacer des membres et changer les rôles."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button variant="primary" loading={busy} onClick={submit} icon={<Users2 className="h-4 w-4" />}>
            Créer {preview.length ? `${preview.length} groupe${preview.length > 1 ? "s" : ""}` : "les groupes"}
          </Button>
        </>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        {/* Réglages */}
        <div className="space-y-4">
          <Field label="Cours" required>
            <Select value={f.course_id} onChange={(e) => set("course_id", e.target.value)} searchable>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name} ({c.students_count})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Titre" required>
            <Input value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="ex. TP 2 — Réseaux locaux" maxLength={160} />
          </Field>
          <Field label="Consignes" hint="optionnel">
            <Textarea value={f.description} onChange={(e) => set("description", e.target.value)} placeholder="Sujet, date de remise, organisation…" className="min-h-[70px]" />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Personnes par groupe" required>
              <Input type="number" inputMode="numeric" min={1} max={500} value={f.group_size} onChange={(e) => set("group_size", Math.max(1, Math.min(500, Number(e.target.value) || 1)))} />
            </Field>
            <Field label="Ordre de la liste">
              <Select value={f.order_by} onChange={(e) => set("order_by", e.target.value as GroupOrder)}>
                <option value="name">Alphabétique</option>
                <option value="matricule">Par matricule</option>
                <option value="random">Au hasard</option>
              </Select>
            </Field>
          </div>

          <Field label="Noms des groupes">
            <div className="mb-2 inline-flex rounded-lg border border-line p-0.5 text-xs">
              {(
                [
                  ["pattern", "Modèle"],
                  ["list", "Liste libre"],
                ] as const
              ).map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => (setNameMode(k), setNameEdits({}))}
                  className={cn("rounded-md px-3 py-1 font-medium transition", nameMode === k ? "bg-primary text-primary-fg" : "text-muted hover:text-fg")}
                >
                  {l}
                </button>
              ))}
            </div>
            {nameMode === "pattern" ? (
              <>
                <Input value={f.name_pattern} onChange={(e) => (set("name_pattern", e.target.value), setNameEdits({}))} maxLength={60} />
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                  {"{n}"} = 1, 2… · {"{A}"} = A, B… · {"{a}"} = a, b… · {"{nn}"} = 01, 02… · plages : {"{a-b}{1-4}{a-d}"} → a1a, a1b… b4d
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {NAME_PRESETS.map((p) => (
                    <button
                      key={p.pattern}
                      type="button"
                      onClick={() => (set("name_pattern", p.pattern), setNameEdits({}))}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-xs transition",
                        f.name_pattern === p.pattern ? "border-brand-500 bg-accent-soft text-accent" : "border-line text-muted hover:bg-hover hover:text-fg"
                      )}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <Textarea
                  value={nameList}
                  onChange={(e) => (setNameList(e.target.value), setNameEdits({}))}
                  placeholder="a1a, a2a, a1b, a1c, a3a, a3d, b1a, b4a, b4c, b4d"
                  className="min-h-[70px] font-mono text-[13px]"
                />
                <p className={cn("mt-1.5 text-[11px]", listCount && listCount < preview.length ? "text-amber-600" : "text-muted")}>
                  Séparez par des virgules ou des retours à la ligne · {listCount} nom(s) pour {preview.length} groupe(s)
                  {listCount && listCount < preview.length ? " : les groupes en trop s'appelleront « Groupe N »" : ""}
                </p>
              </>
            )}
            <p className="mt-1 text-[11px] text-muted">Vous pouvez aussi renommer chaque groupe directement dans l&apos;aperçu.</p>
          </Field>

          <Field label="Mode de répartition">
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {[0, 1, 2, 3].map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => set("skip", k)}
                  className={cn(
                    "rounded-lg border px-2 py-2 text-left text-xs transition",
                    f.skip === k ? "border-brand-500 bg-accent-soft ring-1 ring-brand-500" : "border-line hover:bg-hover"
                  )}
                >
                  <div className="font-semibold">{k === 0 ? "À la suite" : `Sauter ${k}`}</div>
                  <div className="mt-0.5 text-muted tabular">{k === 0 ? "1, 2, 3, 4" : Array.from({ length: 3 }, (_, i) => 1 + i * (k + 1)).join(", ") + "…"}</div>
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-muted">
              {f.skip === 0
                ? "Les personnes sont prises dans l'ordre de la liste."
                : `On prend une personne sur ${stride} : 1, ${1 + stride}, ${1 + 2 * stride}… puis 2, ${2 + stride}, ${2 + 2 * stride}…`}
            </p>
          </Field>

          <Field label="S'il reste des personnes">
            <Select value={f.remainder} onChange={(e) => set("remainder", e.target.value as GroupRemainder)}>
              <option value="spread">Les ajouter aux premiers groupes</option>
              <option value="last">Faire un dernier groupe plus petit</option>
            </Select>
          </Field>

          <Switch checked={f.is_published} onChange={(v) => set("is_published", v)} label="Visible par les étudiants" description="Ils sont prévenus et voient leur groupe tout de suite." />
        </div>

        {/* Aperçu */}
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold">Aperçu</h4>
            <span className="text-xs text-muted">
              {people ? `${people.length} étudiant(s) · ${preview.length} groupe(s)` : course ? "" : "Choisissez un cours"}
            </span>
            {f.order_by === "random" && (
              <Button size="xs" variant="outline" className="ml-auto" icon={<Shuffle className="h-3.5 w-3.5" />} onClick={() => setSeed(Math.floor(Math.random() * 1e9) + 1)}>
                Mélanger
              </Button>
            )}
          </div>
          <div className="scrollbar-thin max-h-[52vh] space-y-2 overflow-y-auto rounded-xl border border-line bg-subtle p-2 lg:max-h-[560px]">
            {loading && !people ? (
              <Loader label="Chargement des étudiants…" size="md" className="py-12" />
            ) : !people?.length ? (
              <p className="px-3 py-12 text-center text-sm text-muted">{f.course_id ? "Aucun étudiant inscrit à ce cours." : "Aucun cours sélectionné."}</p>
            ) : (
              preview.map((members, i) => (
                <div key={i} className="rounded-lg border border-line bg-surface">
                  <div className="flex items-center justify-between gap-2 border-b border-line px-2 py-1.5">
                    <input
                      value={names[i]}
                      onChange={(e) => setNameEdits({ ...nameEdits, [i]: e.target.value })}
                      maxLength={120}
                      title="Cliquez pour renommer"
                      className="min-w-0 flex-1 rounded-md bg-transparent px-1.5 py-1 text-sm font-semibold outline-none hover:bg-hover focus:bg-subtle focus:ring-2 focus:ring-brand-500/30"
                    />
                    <span className="shrink-0 pr-1 text-xs text-muted tabular">{members.length} pers.</span>
                  </div>
                  <ol className="px-1.5 py-1 text-[13px]">
                    {members.map((p, j) => {
                      const chief = (leaders[i] ?? members[0].id) === p.id;
                      return (
                        <li key={p.id}>
                          <button
                            type="button"
                            onClick={() => setLeaders({ ...leaders, [i]: p.id })}
                            title={chief ? "Chef du groupe" : "Choisir comme chef"}
                            className={cn("group flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left transition", chief ? "bg-accent-soft" : "hover:bg-hover")}
                          >
                            <span className="w-5 shrink-0 text-right text-xs text-faint tabular">{rank.get(p.id) ?? j + 1}</span>
                            <span className={cn("min-w-0 flex-1 truncate", chief && "font-medium")}>{p.full_name}</span>
                            {chief ? (
                              <Badge tone="blue">
                                <Crown className="h-3 w-3" /> Chef
                              </Badge>
                            ) : (
                              <Crown className="h-3.5 w-3.5 shrink-0 text-faint opacity-0 transition group-hover:opacity-100" />
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ))
            )}
          </div>
          <p className="mt-2 text-xs text-muted">Cliquez sur un membre pour le nommer chef (le premier par défaut). Le chiffre est sa position dans la liste.</p>
        </div>
      </div>
    </Modal>
  );
}
