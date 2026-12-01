"use client";

import { useState } from "react";
import { AtSign, CalendarDays, FileUp, Hash, Loader2 } from "lucide-react";
import { Select, Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";
import { FileChip } from "@/components/file-icon";

export type FieldType = "short_text" | "long_text" | "single" | "multiple" | "dropdown" | "number" | "date" | "email" | "scale" | "file";
export type FormField = {
  id: string;
  type: FieldType;
  label: string;
  help: string | null;
  options: { id: string; label: string }[];
  required: boolean;
  config: { min?: number; max?: number; min_label?: string; max_label?: string; placeholder?: string };
};

/** Champ de formulaire côté répondant. */
export function FieldInput({ field, value, onChange, formId, disabled }: { field: FormField; value: unknown; onChange: (v: unknown) => void; formId: string; disabled?: boolean }) {
  const toast = useToast();
  const [uploading, setUploading] = useState(false);
  const c = field.config || {};
  switch (field.type) {
    case "long_text":
      return <Textarea disabled={disabled} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} placeholder={c.placeholder} className="min-h-[120px] rounded-xl px-3.5 py-3 text-[15px]" />;
    case "single":
    case "multiple": {
      const multi = field.type === "multiple";
      const sel = new Set(multi ? ((value as string[]) || []) : value ? [String(value)] : []);
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          {field.options.map((o) => {
            const on = sel.has(o.id);
            return (
              <button
                type="button"
                key={o.id}
                disabled={disabled}
                onClick={() => {
                  if (multi) {
                    const n = new Set(sel);
                    n.has(o.id) ? n.delete(o.id) : n.add(o.id);
                    onChange([...n]);
                  } else onChange(on ? null : o.id);
                }}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-[15px] transition disabled:cursor-not-allowed disabled:opacity-60",
                  on ? "border-brand-500 bg-accent-soft ring-1 ring-brand-500" : "border-line bg-surface hover:border-brand-300 hover:bg-subtle"
                )}
              >
                <span className={cn("grid h-5 w-5 shrink-0 place-items-center border-2 text-[10px] text-white", multi ? "rounded" : "rounded-full", on ? "border-brand-600 bg-brand-600" : "border-line-strong")}>
                  {on && "✓"}
                </span>
                <span className="min-w-0 break-words">{o.label}</span>
              </button>
            );
          })}
        </div>
      );
    }
    case "dropdown":
      return (
        <Select disabled={disabled} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">Choisir…</option>
          {field.options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </Select>
      );
    case "scale": {
      const min = c.min ?? 1;
      const max = c.max ?? 5;
      const items = Array.from({ length: Math.min(11, max - min + 1) }, (_, i) => min + i);
      return (
        <div>
          <div className="flex flex-wrap gap-2">
            {items.map((n) => (
              <button
                type="button"
                key={n}
                disabled={disabled}
                onClick={() => onChange(n)}
                className={cn("h-11 w-11 rounded-xl border text-sm font-semibold transition", Number(value) === n ? "border-brand-600 bg-brand-600 text-white" : "border-line bg-surface hover:border-brand-300")}
              >
                {n}
              </button>
            ))}
          </div>
          {(c.min_label || c.max_label) && (
            <div className="mt-1 flex justify-between text-xs text-muted" style={{ maxWidth: items.length * 52 }}>
              <span>{c.min_label}</span>
              <span>{c.max_label}</span>
            </div>
          )}
        </div>
      );
    }
    case "file": {
      const v = value as { path: string; name: string } | null;
      return (
        <div className="flex flex-wrap items-center gap-3">
          <label className={cn("inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line-strong bg-subtle px-4 py-2.5 text-sm font-medium hover:border-brand-400 hover:bg-hover", (uploading || disabled) && "pointer-events-none opacity-60")}>
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
            {v ? "Remplacer" : "Choisir un fichier"}
            <input
              type="file"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setUploading(true);
                const fd = new FormData();
                fd.append("file", f);
                try {
                  const r = await api<{ path: string; name: string }>(`/api/forms/${formId}/upload`, { form: fd });
                  onChange({ path: r.path, name: r.name });
                } catch (err) {
                  toast.error((err as Error).message);
                } finally {
                  setUploading(false);
                }
              }}
            />
          </label>
          {v && <FileChip name={v.name} href={(v as { url?: string }).url} className="w-fit max-w-full sm:min-w-[220px]" />}
        </div>
      );
    }
    default: {
      const t = field.type;
      return (
        <div className="relative max-w-md">
          {(t === "date" || t === "email" || t === "number") && (
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint">
              {t === "date" ? <CalendarDays className="h-4 w-4" /> : t === "email" ? <AtSign className="h-4 w-4" /> : <Hash className="h-4 w-4" />}
            </span>
          )}
          <input
            disabled={disabled}
            type={t === "number" ? "number" : t === "date" ? "date" : t === "email" ? "email" : "text"}
            inputMode={t === "number" ? "decimal" : undefined}
            min={c.min}
            max={c.max}
            value={(value as string) ?? ""}
            onChange={(e) => onChange(t === "number" ? (e.target.value === "" ? null : Number(e.target.value)) : e.target.value)}
            placeholder={c.placeholder || (t === "email" ? "nom@exemple.com" : t === "short_text" ? "Votre réponse" : undefined)}
            className={cn(
              "h-11 w-full appearance-none rounded-xl border border-line bg-surface px-3.5 text-[15px] text-fg outline-none transition placeholder:text-faint focus:border-brand-500 focus:ring-3 focus:ring-brand-500/15 disabled:opacity-60",
              "[color-scheme:light] dark:[color-scheme:dark] [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-50 [&::-webkit-date-and-time-value]:text-left",
              (t === "date" || t === "email" || t === "number") && "pl-10"
            )}
          />
        </div>
      );
    }
  }
}
