"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Download, Loader2, RotateCcw, Square, Upload, XCircle } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table/data-table";
import { PageHeader, Card, CardHeader } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Field, FileDrop, Input, Select, Switch } from "@/components/ui/form";
import { Badge, Progress } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client";
import { normalize, cn } from "@/lib/utils";
import { useCourses } from "@/hooks/use-data";
import { FileIcon } from "@/components/file-icon";

type Parsed = {
  filename: string;
  headers: string[];
  mapping: Record<string, string | null>;
  email_domain: string;
  existing: { matricules: Record<string, string>; emails: Record<string, string> };
  rows: Record<string, string | null>[];
};

const FIELDS: { key: string; label: string }[] = [
  { key: "matricule", label: "Matricule" },
  { key: "last_name", label: "Nom" },
  { key: "middle_name", label: "Postnom" },
  { key: "first_name", label: "Prénom" },
  { key: "full_name", label: "Nom complet (si non séparé)" },
  { key: "email", label: "E-mail" },
  { key: "username", label: "Nom d'utilisateur" },
  { key: "role", label: "Rôle" },
  { key: "promotion", label: "Promotion" },
  { key: "department", label: "Département" },
  { key: "gender", label: "Sexe" },
  { key: "phone", label: "Téléphone" },
  { key: "title", label: "Titre" },
];

type Row = {
  _i: number;
  matricule: string | null;
  last_name: string;
  middle_name: string;
  first_name: string;
  email: string | null;
  username: string | null;
  role: "admin" | "teacher" | "student" | null;
  promotion: string | null;
  department: string | null;
  gender: "M" | "F" | null;
  phone: string | null;
  title: string | null;
  _status: "new" | "exists" | "error";
  _msg?: string;
  _result?: string;
};

function toRole(v: string | null): Row["role"] {
  const n = normalize(v);
  if (!n) return null;
  if (/^(admin|administrateur)/.test(n)) return "admin";
  if (/^(enseignant|prof|teacher|assistant|ct|charge|docteur)/.test(n)) return "teacher";
  return "student";
}
function toGender(v: string | null): Row["gender"] {
  const n = normalize(v);
  if (/^(m|h|masculin|homme|male)/.test(n)) return "M";
  if (/^(f|feminin|femme|female)/.test(n)) return "F";
  return null;
}

export default function ImportUsersPage() {
  const toast = useToast();
  const { data: courses } = useCourses();
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [mapping, setMapping] = useState<Record<string, string | null>>({});
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [progress, setProgress] = useState<{ done: number; total: number; created: number; updated: number; skipped: number; errors: number; startedAt: number } | null>(null);
  const cancelRef = useRef(false);
  const [opts, setOpts] = useState({
    default_password: "",
    must_change_password: true,
    default_role: "student" as "student" | "teacher" | "admin",
    update_existing: false,
    promotion: "",
    course_ids: [] as string[],
  });
  const [results, setResults] = useState<Record<number, { status: string; message?: string; username?: string }> | null>(null);
  const [summary, setSummary] = useState<{ created: number; updated: number; skipped: number; errors: number } | null>(null);
  const [importing, setImporting] = useState(false);

  const upload = async (files: File[]) => {
    setUploading(true);
    setUploadPct(0);
    try {
      // 1. Lecture du fichier dans le navigateur (aucun calcul Excel sur le serveur)
      const { readSheetFile } = await import("@/lib/xlsx");
      const { headers, rows: raw } = await readSheetFile(files[0], { headerHints: ["nom", "matricule", "email", "prenom"] });
      setUploadPct(100);
      // 2. Le serveur associe les colonnes et signale les comptes existants
      const info = await api<Omit<Parsed, "rows">>("/api/users/import", { body: { filename: files[0].name, headers }, invalidate: false });
      const p: Parsed = {
        ...info,
        rows: raw.slice(0, 5000).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === null ? null : String(v)]))),
      } as Parsed;
      setParsed(p);
      setMapping(p.mapping);
      setResults(null);
      setSummary(null);
      setProgress(null);
      toast.success("Fichier analysé", `${p.rows.length} ligne(s) détectée(s)`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const rows: Row[] = useMemo(() => {
    if (!parsed) return [];
    const domains = parsed.email_domain
      .split(/[,\s]+/)
      .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
      .filter(Boolean);
    const seenMat = new Set<string>();
    const seenEmail = new Set<string>();
    return parsed.rows.map((r, i) => {
      const get = (k: string) => {
        const h = mapping[k];
        const v = h ? r[h] : null;
        return v === null || v === undefined ? null : String(v).trim() || null;
      };
      let last = get("last_name") || "";
      let middle = get("middle_name") || "";
      let first = get("first_name") || "";
      const full = get("full_name");
      if (full && !last && !first) {
        const parts = full.split(/\s+/);
        last = parts[0] || "";
        if (parts.length >= 3) {
          middle = parts[1];
          first = parts.slice(2).join(" ");
        } else first = parts[1] || "";
      }
      const email = get("email")?.toLowerCase() || null;
      const mat = get("matricule");
      const row: Row = {
        _i: i,
        matricule: mat,
        last_name: last,
        middle_name: middle,
        first_name: first,
        email,
        username: get("username"),
        role: toRole(get("role")),
        promotion: get("promotion"),
        department: get("department"),
        gender: toGender(get("gender")),
        phone: get("phone"),
        title: get("title"),
        _status: "new",
      };
      if (!last && !first) Object.assign(row, { _status: "error", _msg: "Nom manquant" });
      else if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) Object.assign(row, { _status: "error", _msg: "E-mail invalide" });
      else if (email && domains.length && !domains.some((d) => email.endsWith("@" + d))) Object.assign(row, { _status: "error", _msg: "Domaine e-mail non autorisé" });
      else if ((mat && seenMat.has(mat.toLowerCase())) || (email && seenEmail.has(email))) Object.assign(row, { _status: "error", _msg: "Doublon dans le fichier" });
      else if ((mat && parsed.existing.matricules[mat.toLowerCase()]) || (email && parsed.existing.emails[email])) Object.assign(row, { _status: "exists", _msg: "Compte existant" });
      if (mat) seenMat.add(mat.toLowerCase());
      if (email) seenEmail.add(email);
      const res = results?.[i];
      if (res) row._result = res.status === "created" ? `Créé (@${res.username})` : res.status === "updated" ? "Mis à jour" : res.status === "skipped" ? "Ignoré" : `Erreur : ${res.message}`;
      return row;
    });
  }, [parsed, mapping, results]);

  const valid = rows.filter((r) => r._status === "new" || (r._status === "exists" && opts.update_existing));

  const BATCH = 20;

  const commit = async (list: Row[]) => {
    const ok = list.filter((r) => r._status !== "error");
    if (!ok.length) return toast.warning("Aucune ligne valide à importer");
    if (!opts.default_password) return toast.error("Définissez le mot de passe par défaut");
    setImporting(true);
    cancelRef.current = false;
    const totals = { created: 0, updated: 0, skipped: 0, errors: 0 };
    const map: Record<number, { status: string; message?: string; username?: string }> = { ...(results || {}) };
    setProgress({ done: 0, total: ok.length, ...totals, startedAt: Date.now() });
    try {
      for (let start = 0; start < ok.length; start += BATCH) {
        if (cancelRef.current) break;
        const chunk = ok.slice(start, start + BATCH);
        const r = await api<{ created: number; updated: number; skipped: number; errors: number; results: { index: number; status: string; message?: string; username?: string }[] }>(
          "/api/users/import/commit",
          {
            body: {
              rows: chunk.map(({ _i, _status, _msg, _result, ...x }) => (void _i, void _status, void _msg, void _result, x)),
              default_password: opts.default_password,
              must_change_password: opts.must_change_password,
              default_role: opts.default_role,
              update_existing: opts.update_existing,
              course_ids: opts.course_ids,
              promotion: opts.promotion || null,
              final: start + BATCH >= ok.length,
              totals: { created: totals.created, updated: totals.updated },
            },
          }
        );
        r.results.forEach((x) => (map[chunk[x.index]._i] = x));
        totals.created += r.created;
        totals.updated += r.updated;
        totals.skipped += r.skipped;
        totals.errors += r.errors;
        setResults({ ...map });
        setProgress((p) => (p ? { ...p, done: Math.min(ok.length, start + chunk.length), ...totals } : p));
      }
      setSummary(totals);
      if (cancelRef.current) toast.warning("Import interrompu", `${totals.created} créé(s) avant l'arrêt`);
      else toast.success("Import terminé", `${totals.created} créé(s), ${totals.updated} mis à jour, ${totals.errors} erreur(s)`);
    } catch (e) {
      setSummary(totals);
      toast.error((e as Error).message);
    } finally {
      setImporting(false);
    }
  };

  const pct = progress ? Math.round((progress.done / Math.max(1, progress.total)) * 100) : 0;
  const eta = (() => {
    if (!progress || !progress.done || progress.done >= progress.total) return null;
    const perRow = (Date.now() - progress.startedAt) / progress.done;
    const sec = Math.ceil((perRow * (progress.total - progress.done)) / 1000);
    return sec < 60 ? `${sec} s restantes` : `${Math.ceil(sec / 60)} min restantes`;
  })();

  const columns: Column<Row>[] = [
    {
      id: "status",
      header: "Statut",
      accessor: (r) => (r._result ? r._result : r._status === "new" ? "Nouveau" : r._status === "exists" ? "Existant" : "Erreur"),
      filter: "select",
      cell: (r) =>
        r._result ? (
          <Badge tone={r._result.startsWith("Erreur") ? "red" : r._result.startsWith("Ignoré") ? "gray" : "green"}>{r._result}</Badge>
        ) : r._status === "new" ? (
          <Badge tone="blue">Nouveau</Badge>
        ) : r._status === "exists" ? (
          <Badge tone="amber">{opts.update_existing ? "Mise à jour" : "Existant"}</Badge>
        ) : (
          <Badge tone="red">{r._msg}</Badge>
        ),
    },
    { id: "matricule", header: "Matricule", accessor: (r) => r.matricule, filter: "text" },
    { id: "last_name", header: "Nom", accessor: (r) => r.last_name, filter: "text" },
    { id: "middle_name", header: "Postnom", accessor: (r) => r.middle_name, filter: "text" },
    { id: "first_name", header: "Prénom", accessor: (r) => r.first_name, filter: "text" },
    { id: "email", header: "E-mail", accessor: (r) => r.email, filter: "text" },
    { id: "role", header: "Rôle", accessor: (r) => r.role ?? `(${opts.default_role})`, filter: "select" },
    { id: "promotion", header: "Promotion", accessor: (r) => opts.promotion || r.promotion, filter: "select" },
    { id: "department", header: "Département", accessor: (r) => r.department, filter: "select", hidden: true },
    { id: "gender", header: "Sexe", accessor: (r) => r.gender, filter: "select", hidden: true },
    { id: "phone", header: "Téléphone", accessor: (r) => r.phone, hidden: true },
  ];

  return (
    <>
      <PageHeader
        title="Importer des comptes"
        description="Importez une liste Excel (.xlsx) ou CSV d'étudiants ou d'enseignants. Un mot de passe par défaut leur est attribué."
        actions={
          <>
            <Link href="/dashboard/users">
              <Button size="sm" variant="ghost" icon={<ArrowLeft className="h-4 w-4" />}>
                Retour
              </Button>
            </Link>
            <Button size="sm" icon={<Download className="h-4 w-4" />} onClick={async () => {
                const { downloadUserTemplate } = await import("@/lib/xlsx");
                await downloadUserTemplate();
              }}>
              Modèle Excel
            </Button>
          </>
        }
      />

      {!parsed ? (
        <Card className="p-6">
          {uploading ? (
            <div className="mx-auto max-w-md py-8 text-center">
              <Loader2 className="mx-auto h-6 w-6 animate-spin text-accent" />
              <div className="mt-3 text-3xl font-semibold tabular">{uploadPct < 100 ? `${uploadPct} %` : "Analyse…"}</div>
              <p className="mt-1 text-sm text-muted">{uploadPct < 100 ? "Envoi du fichier" : "Lecture et vérification des lignes"}</p>
              <Progress value={uploadPct < 100 ? uploadPct : 100} className={cn("mt-4 h-2", uploadPct >= 100 && "animate-pulse")} />
            </div>
          ) : (
            <FileDrop onFiles={upload} accept=".xlsx,.csv" label="Glissez votre fichier Excel ici ou cliquez pour parcourir" hint="Colonnes reconnues automatiquement : Matricule, Nom, Postnom, Prénom, Email, Rôle, Promotion, Sexe, Téléphone…" />
          )}
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
            <Card>
              <CardHeader
                icon={<FileIcon name={parsed.filename} variant="inline" size={18} />}
                title={parsed.filename}
                description={`${parsed.rows.length} lignes · ${parsed.headers.length} colonnes`}
                action={
                  <Button size="sm" variant="ghost" icon={<RotateCcw className="h-4 w-4" />} onClick={() => setParsed(null)}>
                    Changer de fichier
                  </Button>
                }
              />
              <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
                {FIELDS.map((f) => (
                  <Field key={f.key} label={f.label}>
                    <Select value={mapping[f.key] || ""} onChange={(e) => setMapping((m) => ({ ...m, [f.key]: e.target.value || null }))} className={cn(!mapping[f.key] && "text-faint")}>
                      <option value="">— Ignorer —</option>
                      {parsed.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ))}
              </div>
            </Card>
            <Card>
              <CardHeader title="Options d'import" />
              <div className="space-y-4 p-5">
                <Field label="Mot de passe par défaut" required hint="Communiquez-le aux utilisateurs ; ils devront le changer.">
                  <Input value={opts.default_password} onChange={(e) => setOpts({ ...opts, default_password: e.target.value })} placeholder="ex. Etudiant@2026" />
                </Field>
                <Field label="Rôle par défaut (si colonne vide)">
                  <Select value={opts.default_role} onChange={(e) => setOpts({ ...opts, default_role: e.target.value as typeof opts.default_role })}>
                    <option value="student">Étudiant</option>
                    <option value="teacher">Enseignant</option>
                    <option value="admin">Administrateur</option>
                  </Select>
                </Field>
                <Field label="Forcer la promotion" hint="Optionnel : remplace la colonne Promotion">
                  <Input value={opts.promotion} onChange={(e) => setOpts({ ...opts, promotion: e.target.value })} placeholder="ex. L2 Droit" />
                </Field>
                <Field label="Inscrire aux cours">
                  <div className="flex flex-wrap gap-1.5">
                    {(courses || []).map((c) => {
                      const on = opts.course_ids.includes(c.id);
                      return (
                        <button key={c.id} onClick={() => setOpts({ ...opts, course_ids: on ? opts.course_ids.filter((x) => x !== c.id) : [...opts.course_ids, c.id] })}>
                          <Badge tone={on ? "blue" : "gray"}>{c.code}</Badge>
                        </button>
                      );
                    })}
                  </div>
                </Field>
                <Switch checked={opts.must_change_password} onChange={(v) => setOpts({ ...opts, must_change_password: v })} label="Changement du mot de passe obligatoire" />
                <Switch checked={opts.update_existing} onChange={(v) => setOpts({ ...opts, update_existing: v })} label="Mettre à jour les comptes existants" description="Correspondance par matricule ou e-mail" />
                <Button variant="primary" className="w-full" loading={importing} icon={<Upload className="h-4 w-4" />} onClick={() => commit(valid)}>
                  {importing ? `Import… ${pct} %` : `Importer ${valid.length} ligne(s) valide(s)`}
                </Button>
                {summary && (
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <div className="flex items-center gap-2 rounded-lg bg-success-50 p-2 text-success-700 dark:bg-success-500/10 dark:text-success-400">
                      <CheckCircle2 className="h-4 w-4" /> {summary.created} créé(s)
                    </div>
                    <div className="rounded-lg bg-accent-soft p-2 text-accent">{summary.updated} mis à jour</div>
                    <div className="rounded-lg bg-hover p-2 text-muted">{summary.skipped} ignoré(s)</div>
                    <div className="flex items-center gap-2 rounded-lg bg-red-50 p-2 text-red-700 dark:bg-red-500/10 dark:text-red-300">
                      <XCircle className="h-4 w-4" /> {summary.errors} erreur(s)
                    </div>
                  </div>
                )}
              </div>
            </Card>
          </div>

          {progress && (
            <Card className="p-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-sm text-muted">
                    {importing ? <Loader2 className="h-4 w-4 animate-spin text-accent" /> : <CheckCircle2 className="h-4 w-4 text-success-600" />}
                    {importing ? "Import en cours…" : cancelRef.current ? "Import interrompu" : "Import terminé"}
                    {eta && importing && <span className="text-faint">· {eta}</span>}
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-4xl font-semibold tracking-tight tabular">{pct} %</span>
                    <span className="text-sm text-muted tabular">
                      {progress.done} / {progress.total} ligne(s)
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge tone="green">{progress.created} créé(s)</Badge>
                  <Badge tone="blue">{progress.updated} mis à jour</Badge>
                  <Badge tone="gray">{progress.skipped} ignoré(s)</Badge>
                  <Badge tone="red">{progress.errors} erreur(s)</Badge>
                  {importing && (
                    <Button size="sm" variant="outline" icon={<Square className="h-3.5 w-3.5" />} onClick={() => (cancelRef.current = true)}>
                      Arrêter
                    </Button>
                  )}
                </div>
              </div>
              <Progress value={pct} tone={!importing && progress.errors ? "amber" : importing ? "blue" : "green"} className="mt-4 h-2.5" />
            </Card>
          )}

          <DataTable
            id="users-import-preview"
            data={rows}
            columns={columns}
            rowKey={(r) => String(r._i)}
            quickFilters={["status"]}
            exportName="apercu-import"
            batchActions={(sel) => (
              <Button size="sm" variant="primary" loading={importing} icon={<Upload className="h-4 w-4" />} onClick={() => commit(sel)}>
                Importer la sélection
              </Button>
            )}
          />
        </div>
      )}
    </>
  );
}
