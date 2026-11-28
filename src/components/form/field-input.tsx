"use client";

import { useState } from "react";
import { FileUp, Loader2, Paperclip } from "lucide-react";
import { Input, Select, Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";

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
      return <Textarea disabled={disabled} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} placeholder={c.placeholder} className="min-h-[110px]" />;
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
                className={cn("flex items-center gap-3 rounded-xl border-2 px-3.5 py-2.5 text-left text-sm transition", on ? "border-brand-500 bg-accent-soft" : "border-line hover:border-brand-300")}
              >
                <span className={cn("grid h-5 w-5 shrink-0 place-items-center border-2 text-[10px] text-white", multi ? "rounded" : "rounded-full", on ? "border-brand-600 bg-brand-600" : "border-line-strong")}>
                  {on && "✓"}
                </span>
                {o.label}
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
                className={cn("h-11 w-11 rounded-xl border-2 text-sm font-semibold transition", Number(value) === n ? "border-brand-600 bg-brand-600 text-white" : "border-line hover:border-brand-300")}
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
          <label className={cn("inline-flex cursor-pointer items-center gap-2 rounded-xl border-2 border-dashed border-line-strong px-4 py-2.5 text-sm hover:border-brand-400", (uploading || disabled) && "pointer-events-none opacity-60")}>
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
          {v && (
            <span className="inline-flex items-center gap-1 text-sm text-success-600">
              <Paperclip className="h-4 w-4" /> {v.name}
            </span>
          )}
        </div>
      );
    }
    default:
      return (
        <Input
          disabled={disabled}
          type={field.type === "number" ? "number" : field.type === "date" ? "date" : field.type === "email" ? "email" : "text"}
          min={c.min}
          max={c.max}
          value={(value as string) ?? ""}
          onChange={(e) => onChange(field.type === "number" ? (e.target.value === "" ? null : Number(e.target.value)) : e.target.value)}
          placeholder={c.placeholder}
          className="max-w-lg"
        />
      );
  }
}
