/**
 * Pondération par type d'évaluation (ex. TD & TP 15 %, Interrogation 20 %, Exposés 15 %, Examens 50 %).
 * Code partagé : fiche de cotation (navigateur) et export Excel.
 *
 * Pour chaque type : part obtenue = (somme des cotes / somme des maxima du type) × pourcentage.
 * Total /100 = somme des parts (ramenée aux types qui ont au moins une évaluation).
 * Sans pondération, on garde l'ancien calcul (coefficient de chaque évaluation).
 */

/** Clé d'un type : l'id de la catégorie, ou « exam » pour les tests en ligne. */
export const EXAM_KEY = "exam";

export type WeightRow = { category_key: string; percent: number };

export type WAssessment = { id: string; kind?: string; max_score: number; weight: number; category_id: string | null; category_name: string; category_color: string };

export type WCategory = { key: string; name: string; color: string; percent: number; max: number; ids: string[] };

export const keyOf = (a: Pick<WAssessment, "kind" | "category_id">) => (a.kind === "exam" || !a.category_id ? EXAM_KEY : a.category_id);

/** Types présents dans les colonnes de la fiche, avec leur pourcentage. */
export function weightCategories(assessments: WAssessment[], weights: WeightRow[] = []): WCategory[] {
  const map = new Map<string, WCategory>();
  for (const a of assessments) {
    const k = keyOf(a);
    const c = map.get(k) ?? { key: k, name: a.category_name, color: a.category_color, percent: 0, max: 0, ids: [] };
    c.max += Number(a.max_score) || 0;
    c.ids.push(a.id);
    map.set(k, c);
  }
  for (const w of weights) {
    const c = map.get(w.category_key);
    if (c) c.percent = Number(w.percent) || 0;
  }
  return [...map.values()];
}

/** La pondération est active dès qu'au moins un pourcentage est défini. */
export const weightingActive = (weights: WeightRow[] = []) => weights.some((w) => Number(w.percent) > 0);

export type RowResult = {
  /** Somme brute des cotes et des maxima. */
  total: number;
  max: number;
  /** Pourcentage final (pondéré si la pondération est active). */
  pct: number | null;
  /** Note ramenée à l'échelle de l'établissement (/10, /20…). */
  onScale: number | null;
  /** Part de chaque type : points obtenus sur son pourcentage. */
  byCat: Record<string, { score: number; max: number; points: number | null }>;
};

/** Calcule les totaux d'un étudiant. `cell(id)` donne sa cote pour une colonne. */
export function computeRow(
  assessments: WAssessment[],
  cell: (id: string) => { score: number | null; is_absent: boolean } | undefined,
  weights: WeightRow[],
  scale: number
): RowResult {
  let total = 0;
  let max = 0;
  let wSum = 0;
  let wTot = 0;
  const byCat: RowResult["byCat"] = {};
  for (const a of assessments) {
    const x = cell(a.id);
    const m = Number(a.max_score) || 0;
    const v = x?.score != null ? Number(x.score) : 0;
    max += m;
    total += v;
    wTot += Number(a.weight) || 0;
    if (m) wSum += (v / m) * (Number(a.weight) || 0);
    const k = keyOf(a);
    const c = (byCat[k] ||= { score: 0, max: 0, points: null });
    c.score += v;
    c.max += m;
  }
  if (weightingActive(weights)) {
    const cats = weightCategories(assessments, weights);
    let pts = 0;
    let used = 0;
    for (const c of cats) {
      const b = byCat[c.key];
      if (!c.percent || !b?.max) continue;
      b.points = Math.round((b.score / b.max) * c.percent * 100) / 100;
      pts += (b.score / b.max) * c.percent;
      used += c.percent;
    }
    const pct = used ? (pts / used) * 100 : null;
    return { total, max, pct, onScale: pct != null ? (pct / 100) * scale : null, byCat };
  }
  return { total, max, pct: max ? (total / max) * 100 : null, onScale: wTot ? (wSum / wTot) * scale : null, byCat };
}
