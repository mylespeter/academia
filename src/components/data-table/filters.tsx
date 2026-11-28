"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Plus, X } from "lucide-react";
import { Popover, MenuItem } from "@/components/ui/overlay";
import { Checkbox, Input, SearchInput } from "@/components/ui/form";
import { cn, normalize } from "@/lib/utils";
import { OPS, describeRule, defaultOp, fmtExport, isEmpty } from "./logic";
import type { Column, FilterRule } from "./types";

export function deriveOptions<T>(col: Column<T>, data: T[]) {
  if (col.options) return col.options;
  const set = new Map<string, number>();
  for (const r of data) {
    const v = col.accessor?.(r);
    const items = Array.isArray(v) ? v : [v];
    for (const it of items) {
      if (isEmpty(it)) continue;
      const k = fmtExport(it);
      set.set(k, (set.get(k) || 0) + 1);
    }
  }
  return Array.from(set.keys())
    .sort((a, b) => a.localeCompare(b, "fr", { numeric: true }))
    .map((v) => ({ value: v, label: v }));
}

function RuleEditor<T>({
  rule,
  col,
  data,
  onChange,
}: {
  rule: FilterRule;
  col: Column<T>;
  data: T[];
  onChange: (r: FilterRule) => void;
}) {
  const type = col.filter || "text";
  const [q, setQ] = useState("");
  const options = useMemo(() => (type === "select" ? deriveOptions(col, data) : []), [type, col, data]);
  const shown = options.filter((o) => !q || normalize(o.label).includes(normalize(q)));
  const noValue = ["empty", "not_empty", "is_true", "is_false"].includes(rule.op);

  return (
    <div className="w-[min(280px,calc(100vw-32px))] p-2">
      <div className="mb-2 flex flex-wrap gap-1">
        {OPS[type].map((o) => (
          <button
            key={o.op}
            onClick={() => onChange({ ...rule, op: o.op })}
            className={cn(
              "rounded-md border px-2 py-0.5 text-xs transition",
              rule.op === o.op ? "border-brand-500 bg-accent-soft text-accent" : "border-line text-muted hover:bg-hover"
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
      {!noValue && type === "select" && (
        <>
          {options.length > 6 && <SearchInput value={q} onChange={setQ} placeholder="Filtrer les valeurs…" className="mb-1.5" />}
          <div className="scrollbar-thin max-h-60 overflow-y-auto">
            {shown.map((o) => {
              const on = (rule.values || []).includes(o.value);
              return (
                <div
                  key={o.value}
                  className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-hover"
                  onClick={() =>
                    onChange({ ...rule, values: on ? (rule.values || []).filter((v) => v !== o.value) : [...(rule.values || []), o.value] })
                  }
                >
                  <Checkbox checked={on} />
                  <span className="truncate">{o.label}</span>
                </div>
              );
            })}
            {!shown.length && <p className="px-2 py-3 text-center text-xs text-muted">Aucune valeur</p>}
          </div>
          {(rule.values || []).length > 0 && (
            <button className="mt-1 w-full rounded-md px-2 py-1 text-left text-xs text-muted hover:bg-hover" onClick={() => onChange({ ...rule, values: [] })}>
              Tout désélectionner
            </button>
          )}
        </>
      )}
      {!noValue && type !== "select" && type !== "boolean" && (
        <div className="flex items-center gap-2">
          <Input
            autoFocus
            type={type === "number" ? "number" : type === "date" ? "date" : "text"}
            value={rule.value ?? ""}
            onChange={(e) => onChange({ ...rule, value: e.target.value })}
            placeholder="Valeur"
            className="h-8"
          />
          {rule.op === "between" && (
            <Input
              type={type === "number" ? "number" : "date"}
              value={rule.value2 ?? ""}
              onChange={(e) => onChange({ ...rule, value2: e.target.value })}
              placeholder="et"
              className="h-8"
            />
          )}
        </div>
      )}
    </div>
  );
}

export function FilterChip<T>({
  rule,
  col,
  data,
  onChange,
  onRemove,
  defaultOpen,
}: {
  rule: FilterRule;
  col: Column<T>;
  data: T[];
  onChange: (r: FilterRule) => void;
  onRemove: () => void;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  const active =
    ["empty", "not_empty", "is_true", "is_false"].includes(rule.op) ||
    (rule.values && rule.values.length > 0) ||
    (rule.value !== undefined && rule.value !== "");
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger={({ toggle }) => (
        <span
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-full border pl-3 pr-1.5 text-[13px] transition",
            active ? "border-brand-300 bg-accent-soft text-accent dark:border-brand-500/40" : "border-line bg-surface text-fg hover:bg-hover"
          )}
        >
          <button onClick={toggle} className="inline-flex items-center gap-1.5">
            {col.icon && <span className="[&>svg]:h-3.5 [&>svg]:w-3.5">{col.icon}</span>}
            <span className="font-medium">{col.header}</span>
            {active && <span className="max-w-[180px] truncate opacity-80">: {describeRule(rule, col as Column<unknown>)}</span>}
            <ChevronDown className="h-3.5 w-3.5 opacity-60" />
          </button>
          {active ? (
            <button onClick={onRemove} className="rounded-full p-0.5 hover:bg-black/5 dark:hover:bg-white/10" title="Retirer le filtre">
              <X className="h-3.5 w-3.5" />
            </button>
          ) : (
            <span className="w-0.5" />
          )}
        </span>
      )}
    >
      <RuleEditor rule={rule} col={col} data={data} onChange={onChange} />
    </Popover>
  );
}

export function AddFilter<T>({ columns, onAdd }: { columns: Column<T>[]; onAdd: (c: Column<T>) => void }) {
  const [q, setQ] = useState("");
  const list = columns.filter((c) => c.accessor && c.filter && (!q || normalize(c.header).includes(normalize(q))));
  return (
    <Popover
      width={240}
      trigger={({ toggle }) => (
        <button onClick={toggle} className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[13px] text-muted hover:bg-hover hover:text-fg">
          <Plus className="h-3.5 w-3.5" /> Ajouter un filtre
        </button>
      )}
    >
      {(close) => (
        <div className="p-1">
          <SearchInput value={q} onChange={setQ} placeholder="Colonne…" className="mb-1" autoFocus />
          <div className="scrollbar-thin max-h-72 overflow-y-auto">
            {list.map((c) => (
              <MenuItem
                key={c.id}
                icon={c.icon}
                onClick={() => {
                  onAdd(c);
                  close();
                }}
              >
                {c.header}
              </MenuItem>
            ))}
          </div>
        </div>
      )}
    </Popover>
  );
}

export const newRule = <T,>(c: Column<T>): FilterRule => ({
  id: `${c.id}-${Math.random().toString(36).slice(2, 7)}`,
  col: c.id,
  op: defaultOp(c.filter || "text"),
  values: [],
});
