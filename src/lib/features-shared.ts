/** Fonctionnalités que l'administrateur peut activer / désactiver par rôle (partagé client + serveur). */
export const FEATURES = [
  { key: "grades", label: "Cotes", description: "Saisie des cotes, fiches de cotation, « Mes cotes » pour les étudiants" },
  { key: "exams", label: "Tests en ligne", description: "Création, passage et correction des tests en ligne" },
  { key: "forms", label: "Formulaires", description: "Création, remplissage et réponses des formulaires" },
  { key: "groups", label: "Groupes de travail", description: "Groupes, messages, rencontres et appel" },
  { key: "apps", label: "Applications", description: "Simulateur de commandes et autres applications" },
  { key: "documents", label: "Documents", description: "Documents des cours et bibliothèque de documents" },
] as const;

export type FeatureKey = (typeof FEATURES)[number]["key"];

export interface FeatureConfig {
  /** Interrupteur par rôle : absent = activé */
  teacher: Partial<Record<FeatureKey, boolean>>;
  student: Partial<Record<FeatureKey, boolean>>;
  /** Enseignants autorisés même si la fonctionnalité est désactivée pour le rôle */
  allow: Partial<Record<FeatureKey, string[]>>;
}

export const EMPTY_FEATURES: FeatureConfig = { teacher: {}, student: {}, allow: {} };

/** Fonctionnalités désactivées pour cet utilisateur (l'admin n'est jamais limité). */
export function disabledFor(cfg: Partial<FeatureConfig> | null | undefined, role: string, userId: string): FeatureKey[] {
  if (role === "admin" || (role !== "teacher" && role !== "student")) return [];
  const c = cfg || {};
  return FEATURES.filter((f) => {
    const on = (role === "teacher" ? c.teacher : c.student)?.[f.key] !== false;
    if (on) return false;
    return !(role === "teacher" && (c.allow?.[f.key] || []).includes(userId));
  }).map((f) => f.key);
}

/** Fonctionnalité concernée par une page (null = toujours accessible). */
const PAGE_RULES: [string, FeatureKey][] = [
  ["/dashboard/grades", "grades"],
  ["/student/grades", "grades"],
  ["/dashboard/exams", "exams"],
  ["/student/exams", "exams"],
  ["/take", "exams"],
  ["/dashboard/forms", "forms"],
  ["/student/forms", "forms"],
  ["/forms", "forms"],
  ["/dashboard/groups", "groups"],
  ["/student/groups", "groups"],
  ["/groups", "groups"],
  ["/apps", "apps"],
  ["/dashboard/documents", "documents"],
  ["/student/documents", "documents"],
];
export function featureOfPath(p: string): FeatureKey | null {
  const r = PAGE_RULES.find(([pre]) => p === pre || p.startsWith(pre + "/"));
  return r ? r[1] : null;
}

/** Fonctionnalité concernée par une route d'API. */
const API_RULES: [RegExp, FeatureKey][] = [
  [/^\/api\/(grades|assessments|me\/grades)(\/|$)/, "grades"],
  [/^\/api\/courses\/[^/]+\/(assessments|grades)(\/|$)/, "grades"],
  [/^\/api\/(exams|attempts)(\/|$)/, "exams"],
  [/^\/api\/forms(\/|$)/, "forms"],
  [/^\/api\/(groups|groupings)(\/|$)/, "groups"],
  [/^\/api\/apps(\/|$)/, "apps"],
  [/^\/api\/documents(\/|$)/, "documents"],
];
export function featureOfApi(p: string): FeatureKey | null {
  const r = API_RULES.find(([re]) => re.test(p));
  return r ? r[1] : null;
}
