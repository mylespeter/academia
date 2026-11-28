import { clsx, type ClassValue } from "clsx";

export function cn(...v: ClassValue[]) {
  return clsx(v);
}

/** Minuscule + sans accents : recherche tolérante ("Ngalula" ≈ "ngálula"). */
export function normalize(s: unknown) {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/** Tous les mots de la requête doivent apparaître dans le texte (ordre libre). */
export function matchesAll(haystack: string, query: string) {
  const h = normalize(haystack);
  return normalize(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((t) => h.includes(t));
}

const LOCALE = "fr-FR";

export function fmtDate(d?: string | Date | null, opts: Intl.DateTimeFormatOptions = { day: "2-digit", month: "short", year: "numeric" }) {
  if (!d) return "—";
  const x = new Date(d);
  return isNaN(+x) ? "—" : x.toLocaleDateString(LOCALE, opts);
}
export function fmtTime(d?: string | Date | null) {
  if (!d) return "";
  return new Date(d).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });
}
export function fmtDateTime(d?: string | Date | null) {
  if (!d) return "—";
  return `${fmtDate(d)} · ${fmtTime(d)}`;
}

export function relTime(d?: string | Date | null) {
  if (!d) return "jamais";
  const diff = (new Date(d).getTime() - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto" });
  const abs = Math.abs(diff);
  if (abs < 45) return "à l'instant";
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), "day");
  return fmtDate(d);
}

/** "dans 2 j 4 h" / "expiré" */
export function countdown(to?: string | Date | null, now = Date.now()) {
  if (!to) return "";
  let s = Math.floor((new Date(to).getTime() - now) / 1000);
  if (s <= 0) return "expiré";
  const d = Math.floor(s / 86400);
  s -= d * 86400;
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  if (d) return `${d} j ${h} h`;
  if (h) return `${h} h ${m} min`;
  return `${m} min`;
}

export function fmtScore(n?: number | null, digits = 2) {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return Number(n).toLocaleString(LOCALE, { maximumFractionDigits: digits });
}

export function pct(score?: number | null, max?: number | null) {
  if (score == null || !max) return null;
  return (score / max) * 100;
}

export function initials(name?: string | null) {
  return (name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function fileSize(b?: number | null) {
  if (!b) return "—";
  const u = ["o", "Ko", "Mo", "Go"];
  let i = 0;
  let n = b;
  while (n >= 1024 && i < u.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(i ? 1 : 0)} ${u[i]}`;
}

/** Couleur de score : rouge < 50 %, ambre < 60 %, vert sinon. */
export function scoreTone(p: number | null) {
  if (p == null) return "text-muted";
  if (p < 50) return "text-red-600 dark:text-red-400";
  if (p < 60) return "text-amber-600 dark:text-amber-400";
  return "text-success-600 dark:text-success-400";
}

export function toLocalInput(d?: string | Date | null) {
  if (!d) return "";
  const x = new Date(d);
  const off = x.getTimezoneOffset();
  return new Date(x.getTime() - off * 60000).toISOString().slice(0, 16);
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const ROLE_LABEL: Record<string, string> = { admin: "Administrateur", teacher: "Enseignant", student: "Étudiant" };
