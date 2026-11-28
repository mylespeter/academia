import { normalize } from "@/lib/utils";
import type { Column, FilterOp, FilterRule, FilterType, SortRule } from "./types";

export const isEmpty = (v: unknown) =>
  v === null || v === undefined || (typeof v === "string" && v.trim() === "") || (Array.isArray(v) && v.length === 0) || (typeof v === "number" && Number.isNaN(v));

export const OPS: Record<FilterType, { op: FilterOp; label: string }[]> = {
  text: [
    { op: "contains", label: "contient" },
    { op: "not_contains", label: "ne contient pas" },
    { op: "equals", label: "est égal à" },
    { op: "starts", label: "commence par" },
    { op: "empty", label: "est vide" },
    { op: "not_empty", label: "n'est pas vide" },
  ],
  select: [
    { op: "in", label: "est" },
    { op: "not_in", label: "n'est pas" },
    { op: "empty", label: "est vide" },
    { op: "not_empty", label: "n'est pas vide" },
  ],
  number: [
    { op: "eq", label: "=" },
    { op: "ne", label: "≠" },
    { op: "gt", label: ">" },
    { op: "gte", label: "≥" },
    { op: "lt", label: "<" },
    { op: "lte", label: "≤" },
    { op: "between", label: "entre" },
    { op: "empty", label: "est vide" },
    { op: "not_empty", label: "n'est pas vide" },
  ],
  date: [
    { op: "on", label: "le" },
    { op: "before", label: "avant le" },
    { op: "after", label: "après le" },
    { op: "between", label: "entre" },
    { op: "empty", label: "est vide" },
    { op: "not_empty", label: "n'est pas vide" },
  ],
  boolean: [
    { op: "is_true", label: "oui" },
    { op: "is_false", label: "non" },
  ],
};

export const defaultOp = (t: FilterType): FilterOp => OPS[t][0].op;

const dayKey = (v: unknown) => {
  const d = new Date(v as string);
  return isNaN(+d) ? null : d.toISOString().slice(0, 10);
};

export function matchRule(value: unknown, rule: FilterRule, type: FilterType): boolean {
  const { op } = rule;
  if (op === "empty") return isEmpty(value);
  if (op === "not_empty") return !isEmpty(value);
  if (op === "is_true") return Boolean(value);
  if (op === "is_false") return !value;

  switch (type) {
    case "text": {
      if (!rule.value) return true;
      const v = normalize(value);
      const q = normalize(rule.value);
      if (op === "contains") return v.includes(q);
      if (op === "not_contains") return !v.includes(q);
      if (op === "equals") return v === q;
      if (op === "starts") return v.startsWith(q);
      return true;
    }
    case "select": {
      const vals = rule.values || [];
      if (!vals.length) return true;
      const items = (Array.isArray(value) ? value : [value]).map((x) => String(x ?? ""));
      const hit = items.some((x) => vals.includes(x));
      return op === "not_in" ? !hit : hit;
    }
    case "number": {
      if (rule.value === undefined || rule.value === "") return true;
      if (isEmpty(value)) return false;
      const v = Number(value);
      const a = Number(rule.value);
      const b = Number(rule.value2);
      if (op === "eq") return v === a;
      if (op === "ne") return v !== a;
      if (op === "gt") return v > a;
      if (op === "gte") return v >= a;
      if (op === "lt") return v < a;
      if (op === "lte") return v <= a;
      if (op === "between") return v >= a && (rule.value2 ? v <= b : true);
      return true;
    }
    case "date": {
      if (!rule.value) return true;
      const k = dayKey(value);
      if (!k) return false;
      if (op === "on") return k === rule.value;
      if (op === "before") return k < rule.value;
      if (op === "after") return k > rule.value;
      if (op === "between") return k >= rule.value && (!rule.value2 || k <= rule.value2);
      return true;
    }
    default:
      return true;
  }
}

const collator = new Intl.Collator("fr", { numeric: true, sensitivity: "base" });

export function compare(a: unknown, b: unknown) {
  const ea = isEmpty(a);
  const eb = isEmpty(b);
  if (ea && eb) return 0;
  if (ea) return 1; // vides toujours en fin
  if (eb) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  if (a instanceof Date && b instanceof Date) return +a - +b;
  return collator.compare(String(a), String(b));
}

export function applyAll<T>(
  rows: T[],
  columns: Column<T>[],
  search: string,
  filters: FilterRule[],
  sort: SortRule[]
): T[] {
  const byId = new Map(columns.map((c) => [c.id, c]));
  const terms = normalize(search).split(/\s+/).filter(Boolean);
  const searchCols = columns.filter((c) => c.accessor && c.searchable !== false);

  let out = rows;
  if (terms.length) {
    out = out.filter((r) => {
      const hay = normalize(searchCols.map((c) => fmtExport(c.accessor!(r))).join(" "));
      return terms.every((t) => hay.includes(t));
    });
  }
  const active = filters.filter((f) => byId.get(f.col)?.accessor);
  if (active.length) {
    out = out.filter((r) =>
      active.every((f) => {
        const c = byId.get(f.col)!;
        return matchRule(c.accessor!(r), f, c.filter || "text");
      })
    );
  }
  const sorts = sort.filter((s) => byId.get(s.id)?.accessor);
  if (sorts.length) {
    out = [...out].sort((a, b) => {
      for (const s of sorts) {
        const acc = byId.get(s.id)!.accessor!;
        const va = acc(a);
        const vb = acc(b);
        const ea = isEmpty(va);
        const eb = isEmpty(vb);
        if (ea !== eb) return ea ? 1 : -1; // vides en fin même en ordre décroissant
        const r = compare(va, vb);
        if (r !== 0) return s.desc ? -r : r;
      }
      return 0;
    });
  }
  return out;
}

export function fmtExport(v: unknown): string {
  if (isEmpty(v)) return "";
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "boolean") return v ? "Oui" : "Non";
  if (v instanceof Date) return v.toISOString();
  return String(v);
}

export function describeRule(rule: FilterRule, col: Column<unknown> | undefined): string {
  const type = col?.filter || "text";
  const opLabel = OPS[type].find((o) => o.op === rule.op)?.label ?? rule.op;
  if (rule.op === "empty" || rule.op === "not_empty" || rule.op === "is_true" || rule.op === "is_false") return opLabel;
  if (type === "select") {
    const labels = (rule.values || []).map((v) => col?.options?.find((o) => o.value === v)?.label ?? (v || "(vide)"));
    if (!labels.length) return "tous";
    return `${rule.op === "not_in" ? "≠ " : ""}${labels.slice(0, 2).join(", ")}${labels.length > 2 ? ` +${labels.length - 2}` : ""}`;
  }
  if (rule.op === "between") return `${rule.value || "…"} → ${rule.value2 || "…"}`;
  return `${opLabel} ${rule.value ?? ""}`.trim();
}
