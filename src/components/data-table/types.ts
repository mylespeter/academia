import type { ReactNode } from "react";

export type FilterType = "text" | "select" | "number" | "date" | "boolean";

export interface Column<T> {
  id: string;
  header: string;
  icon?: ReactNode;
  /** Valeur brute utilisée pour le tri, le filtre, la recherche et l'export. */
  accessor?: (row: T) => unknown;
  /** Rendu de la cellule (par défaut : valeur de l'accessor). */
  cell?: (row: T, index: number) => ReactNode;
  sortable?: boolean;
  filter?: FilterType;
  /** Options du filtre "select" (sinon déduites des données). */
  options?: { value: string; label: string }[];
  /** Masquée par défaut. */
  hidden?: boolean;
  /** Peut être masquée (défaut : true). */
  hideable?: boolean;
  searchable?: boolean;
  width?: number;
  minWidth?: number;
  /** Largeur maximale du contenu avant troncature « … » (défaut : 320 px). */
  maxWidth?: number;
  /** Autoriser le retour à la ligne (pas de troncature). */
  wrap?: boolean;
  align?: "left" | "right" | "center";
  exportValue?: (row: T) => string | number | null | undefined;
  /** Exclue de l'export. */
  noExport?: boolean;
  className?: string;
}

export type FilterOp =
  | "contains"
  | "not_contains"
  | "equals"
  | "starts"
  | "in"
  | "not_in"
  | "eq"
  | "ne"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "between"
  | "before"
  | "after"
  | "on"
  | "is_true"
  | "is_false"
  | "empty"
  | "not_empty";

export interface FilterRule {
  id: string; // id unique du filtre
  col: string;
  op: FilterOp;
  value?: string;
  value2?: string;
  values?: string[];
}

export interface SortRule {
  id: string;
  desc: boolean;
}

export interface ViewState {
  order: string[];
  hidden: string[];
  widths: Record<string, number>;
  pageSize: number;
  density: "comfortable" | "compact";
  view: "table" | "list";
}
