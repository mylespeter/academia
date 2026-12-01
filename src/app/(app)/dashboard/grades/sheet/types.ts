export type SheetAssessment = {
  /** uuid d'une évaluation, ou « exam:<uuid> » pour un test passé sur l'app (lecture seule). */
  id: string;
  kind: "assessment" | "exam";
  include_in_sheet: boolean;
  /** Test lié (colonne alimentée par un test en ligne). */
  exam_id: string | null;
  number: number;
  max_score: number;
  weight: number;
  held_on: string | null;
  is_published: boolean;
  category_id: string | null;
  category_name: string;
  category_code: string;
  category_color: string;
  label: string;
  short: string;
  /** Nombre de cotations (≥ 2 : la cote est la somme, saisie dans « Saisie des cotes »). */
  criteria_count?: number;
  /** Évaluation de groupe : son groupement. */
  grouping_id?: string | null;
  grouping_title?: string | null;
};
export type SheetStudent = {
  id: string;
  matricule: string | null;
  first_name: string;
  middle_name: string;
  last_name: string;
  full_name: string;
  email: string | null;
  promotion: string | null;
  gender: string | null;
};
export type SheetGrade = { assessment_id: string; student_id: string; score: number | null; is_absent: boolean; source: string; updated_at: string };
export type Sheet = {
  course: { id: string; code: string; name: string; academic_year: string | null; semester: string | null; promotion: string | null };
  assessments: SheetAssessment[];
  students: SheetStudent[];
  grades: SheetGrade[];
  /** Cases de cote des évaluations à plusieurs cotations (de groupe ou non). */
  criteria?: { id: string; assessment_id: string; label: string; max_score: number; position: number }[];
  parts?: { criterion_id: string; assessment_id: string; student_id: string; score: number }[];
  /** Pondération par type (en %) ; vide = pas de pondération. */
  weights?: { category_key: string; percent: number }[];
  teachers: { name: string; title: string | null }[];
  /** Échelle de la note pondérée (10 par défaut). */
  scale: number;
  school?: { name: string | null; academic_year: string | null; pass_mark: number };
};
