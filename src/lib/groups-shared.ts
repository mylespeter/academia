/**
 * Répartition des étudiants en groupes de travail.
 * Code partagé : utilisé par le serveur (création) ET le navigateur (aperçu en direct).
 */

export type GroupOrder = "name" | "matricule" | "random";
export type GroupRemainder = "spread" | "last";

export interface SplitOptions {
  /** Nombre de personnes par groupe. */
  size: number;
  /**
   * Personnes sautées entre deux membres d'un même groupe.
   * 0 : 1, 2, 3, 4…   1 : 1, 3, 5… puis 2, 4, 6…   2 : 1, 4, 7… puis 2, 5, 8… puis 3, 6, 9…
   */
  skip: number;
  /** Reste : réparti dans les premiers groupes (« spread ») ou dernier groupe plus petit (« last »). */
  remainder: GroupRemainder;
}

export const ROLE_LABEL = { leader: "Chef", deputy: "Sous-chef", secretary: "Secrétaire" } as const;
export type GroupRole = keyof typeof ROLE_LABEL;

/** Modèles de nom proposés. */
export const NAME_PRESETS = [
  { pattern: "Groupe {n}", label: "Groupe 1, 2, 3…" },
  { pattern: "Groupe {A}", label: "Groupe A, B, C…" },
  { pattern: "Groupe A{n}", label: "Groupe A1, A2, A3…" },
  { pattern: "Groupe a1{a}", label: "Groupe a1a, a1b, a1c…" },
  { pattern: "Groupe {a-b}{1-4}{a-d}", label: "a1a, a1b… b4d" },
  { pattern: "G{nn}", label: "G01, G02, G03…" },
];

const RANGE = /\{([a-z]|[A-Z]|\d+)-([a-z]|[A-Z]|\d+)\}/g;

function rangeValues(from: string, to: string): string[] {
  if (/^\d+$/.test(from) && /^\d+$/.test(to)) {
    const a = Number(from);
    const b = Number(to);
    const width = from.length > 1 && from.startsWith("0") ? Math.max(from.length, to.length) : 0;
    const out: string[] = [];
    for (let i = a; a <= b ? i <= b : i >= b; i += a <= b ? 1 : -1) out.push(width ? String(i).padStart(width, "0") : String(i));
    return out.slice(0, 200);
  }
  if (from.length === 1 && to.length === 1 && /[a-z]/i.test(from) && /[a-z]/i.test(to)) {
    const a = from.charCodeAt(0);
    const b = to.charCodeAt(0);
    const out: string[] = [];
    for (let i = a; a <= b ? i <= b : i >= b; i += a <= b ? 1 : -1) out.push(String.fromCharCode(i));
    return out;
  }
  return [`${from}-${to}`];
}

/**
 * Plages dans le modèle : {a-b}{1-4}{a-d} → a1a, a1b, a1c, a1d, a2a … b4d (la dernière plage varie en premier).
 * Retourne null si le modèle n'a pas de plage.
 */
export function expandRanges(pattern: string, limit = 5000): string[] | null {
  const parts: (string | string[])[] = [];
  let last = 0;
  let found = false;
  for (const m of pattern.matchAll(RANGE)) {
    found = true;
    parts.push(pattern.slice(last, m.index));
    parts.push(rangeValues(m[1], m[2]));
    last = (m.index ?? 0) + m[0].length;
  }
  if (!found) return null;
  parts.push(pattern.slice(last));
  let out = [""];
  for (const p of parts) {
    if (typeof p === "string") out = out.map((x) => x + p);
    else {
      const next: string[] = [];
      for (const x of out) for (const v of p) if (next.length < limit) next.push(x + v);
      out = next;
    }
  }
  return out;
}

/** Liste libre de noms : séparés par des virgules, points-virgules ou retours à la ligne. */
export function parseNameList(text: string) {
  return text
    .split(/[,;\n]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

/** Noms des `count` groupes à partir du modèle (balises simples ou plages). */
export function groupNames(pattern: string, count: number): string[] {
  const list = expandRanges((pattern || "").trim());
  return Array.from({ length: count }, (_, i) => {
    if (!list) return groupName(pattern, i, count);
    // Plus de groupes que de noms dans la plage : on recommence avec un suffixe (a1a-2…)
    const base = list[i] ?? `${list[i % list.length]}-${Math.floor(i / list.length) + 1}`;
    return /\{(n|nn|A|a)\}/.test(base) ? groupName(base, i, count) : base;
  });
}

/** A, B… Z, AA, AB… */
function letters(i: number) {
  let s = "";
  let n = i + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/**
 * Nom du groupe n° i (0 = premier) à partir d'un modèle :
 * {n} → 1, 2, 3   {nn} → 01, 02   {A} → A, B, C   {a} → a, b, c.
 * Sans balise, le numéro est ajouté à la fin (« Équipe » → « Équipe 1 »).
 */
export function groupName(pattern: string, i: number, total = 0) {
  const p = (pattern || "").trim() || "Groupe {n}";
  if (!/\{(n|nn|A|a)\}/.test(p)) return `${p} ${i + 1}`;
  const width = Math.max(2, String(total || i + 1).length);
  return p
    .replace(/\{nn\}/g, String(i + 1).padStart(width, "0"))
    .replace(/\{n\}/g, String(i + 1))
    .replace(/\{A\}/g, letters(i))
    .replace(/\{a\}/g, letters(i).toLowerCase());
}

/** Ordre de passage selon le saut : avec un saut de 1 → 1, 3, 5… puis 2, 4, 6… */
export function interleave<T>(list: T[], skip: number): T[] {
  const stride = Math.max(1, Math.floor(skip) + 1);
  if (stride === 1) return list.slice();
  const out: T[] = [];
  for (let r = 0; r < stride; r++) for (let i = r; i < list.length; i += stride) out.push(list[i]);
  return out;
}

/** Découpe la liste (déjà ordonnée) en groupes. */
export function splitIntoGroups<T>(list: T[], o: SplitOptions): T[][] {
  const size = Math.max(1, Math.floor(o.size) || 1);
  const ordered = interleave(list, o.skip || 0);
  if (!ordered.length) return [];
  if (o.remainder === "last" || ordered.length <= size) {
    const out: T[][] = [];
    for (let i = 0; i < ordered.length; i += size) out.push(ordered.slice(i, i + size));
    return out;
  }
  // Groupes complets ; les personnes restantes sont ajoutées une par une aux premiers groupes
  const count = Math.floor(ordered.length / size);
  const out: T[][] = [];
  for (let g = 0; g < count; g++) out.push(ordered.slice(g * size, (g + 1) * size));
  ordered.slice(count * size).forEach((p, i) => out[i % count].push(p));
  return out;
}

/** Mélange déterministe (aperçu identique au résultat enregistré). */
export function seededShuffle<T>(list: T[], seed: number): T[] {
  const a = list.slice();
  let s = seed >>> 0 || 1;
  const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x6d2b79f5) >>> 0) / 4294967296);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export interface Person {
  id: string;
  full_name: string;
  matricule: string | null;
}

/** Ordre initial de la liste avant répartition. */
export function orderPeople<T extends Person>(list: T[], order: GroupOrder, seed = 1): T[] {
  if (order === "random") return seededShuffle(list, seed);
  const key = (p: T) => (order === "matricule" ? p.matricule || p.full_name : p.full_name) || "";
  return list.slice().sort((a, b) => key(a).localeCompare(key(b), "fr", { numeric: true, sensitivity: "base" }));
}
