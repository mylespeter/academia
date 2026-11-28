"use client";

import {
  Children,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";
import { cn, normalize } from "@/lib/utils";

export type SelectChangeEvent = { target: { value: string; name?: string } };

type Opt = { value: string; label: ReactNode; text: string; disabled?: boolean };

export interface SelectProps {
  value?: string | number | null;
  defaultValue?: string | number;
  /** Même signature qu'un <select> natif : e.target.value */
  onChange?: (e: SelectChangeEvent) => void;
  /** Les options : <option value="…">Libellé</option> (comme un <select> natif). */
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  placeholder?: string;
  name?: string;
  id?: string;
  size?: "sm" | "md";
  /** Recherche dans la liste (automatique au-delà de 8 options). */
  searchable?: boolean;
  /** Largeur minimale du menu (px). */
  menuWidth?: number;
  "aria-label"?: string;
}

function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children);
  return "";
}

function parseOptions(children: ReactNode): Opt[] {
  const out: Opt[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const el = child as ReactElement<{ value?: string | number; children?: ReactNode; disabled?: boolean }>;
    if (el.type === "option") {
      const text = textOf(el.props.children);
      out.push({ value: el.props.value !== undefined ? String(el.props.value) : text, label: el.props.children, text, disabled: el.props.disabled });
    } else if (el.props.children) {
      out.push(...parseOptions(el.props.children)); // fragments, <optgroup>…
    }
  });
  return out;
}

/**
 * Liste déroulante personnalisée (design du système).
 * Remplace <select> : mêmes enfants <option>, même onChange(e => e.target.value).
 * Clavier : ↑ ↓ Entrée Échap Tab, saisie de lettres pour aller à une option, recherche intégrée.
 */
export function Select({
  value,
  defaultValue,
  onChange,
  children,
  className,
  disabled,
  placeholder = "Choisir…",
  name,
  id,
  size = "md",
  searchable,
  menuWidth,
  ...aria
}: SelectProps) {
  const options = useMemo(() => parseOptions(children), [children]);
  const [inner, setInner] = useState(defaultValue !== undefined ? String(defaultValue) : options[0]?.value ?? "");
  const current = value !== undefined && value !== null ? String(value) : inner;
  const selected = options.find((o) => o.value === current);

  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; maxH: number } | null>(null);
  const [mounted, setMounted] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const typeahead = useRef({ text: "", t: 0 });
  const listId = useId();
  const withSearch = searchable ?? options.length > 8;

  useEffect(() => setMounted(true), []);

  const list = useMemo(() => (q ? options.filter((o) => normalize(o.text).includes(normalize(q))) : options), [options, q]);

  const place = useCallback(() => {
    const r = trigger.current?.getBoundingClientRect();
    if (!r) return;
    const width = Math.max(r.width, menuWidth ?? 180);
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const wanted = Math.min(320, list.length * 36 + (withSearch ? 52 : 8));
    const up = below < Math.min(wanted, 200) && above > below;
    const maxH = Math.max(120, Math.min(320, up ? above : below));
    let left = Math.min(r.left, window.innerWidth - width - 8);
    left = Math.max(8, left);
    setPos({ top: up ? r.top - Math.min(wanted, maxH) - 6 : r.bottom + 6, left, width, maxH });
  }, [menuWidth, list.length, withSearch]);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || trigger.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", down);
    return () => document.removeEventListener("mousedown", down);
  }, [open]);

  // Option active = option sélectionnée à l'ouverture
  useEffect(() => {
    if (!open) return;
    setQ("");
    const i = options.findIndex((o) => o.value === current);
    setActive(i >= 0 ? i : 0);
    if (withSearch) setTimeout(() => searchRef.current?.focus(), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => setActive(0), [q]);

  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const choose = (o: Opt | undefined) => {
    if (!o || o.disabled) return;
    if (value === undefined) setInner(o.value);
    if (o.value !== current) onChange?.({ target: { value: o.value, name } });
    setOpen(false);
    trigger.current?.focus();
  };

  const move = (dir: 1 | -1) => {
    if (!list.length) return;
    let i = active;
    for (let k = 0; k < list.length; k++) {
      i = (i + dir + list.length) % list.length;
      if (!list[i].disabled) break;
    }
    setActive(i);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === "ArrowDown") (e.preventDefault(), move(1));
    else if (e.key === "ArrowUp") (e.preventDefault(), move(-1));
    else if (e.key === "Home") (e.preventDefault(), setActive(0));
    else if (e.key === "End") (e.preventDefault(), setActive(list.length - 1));
    else if (e.key === "Enter") (e.preventDefault(), choose(list[active]));
    else if (e.key === "Escape") (e.preventDefault(), setOpen(false), trigger.current?.focus());
    else if (e.key === "Tab") setOpen(false);
    else if (!withSearch && e.key.length === 1 && /\S/.test(e.key)) {
      const now = Date.now();
      typeahead.current.text = now - typeahead.current.t > 700 ? e.key : typeahead.current.text + e.key;
      typeahead.current.t = now;
      const i = list.findIndex((o) => normalize(o.text).startsWith(normalize(typeahead.current.text)));
      if (i >= 0) setActive(i);
    }
  };

  const isPlaceholder = !selected || (selected.value === "" && !selected.text.trim());

  return (
    <>
      <button
        ref={trigger}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={aria["aria-label"]}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onKey}
        className={cn(
          "group flex items-center gap-2 rounded-lg border",
          !/(^|\s)(w-|min-w-|max-w-|flex-1)/.test(className ?? "") && "w-full",
          " bg-surface text-left text-fg transition focus:outline-none disabled:cursor-not-allowed disabled:opacity-60",
          size === "sm" ? "h-8 px-2.5 text-[13px]" : "h-9 px-3 text-sm",
          open ? "border-brand-500 ring-3 ring-brand-500/15" : "border-line hover:border-line-strong focus-visible:border-brand-500 focus-visible:ring-3 focus-visible:ring-brand-500/15",
          className
        )}
      >
        <span className={cn("min-w-0 flex-1 truncate", isPlaceholder && "text-faint")}>{selected ? selected.label : placeholder}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-faint transition", open && "rotate-180 text-accent")} />
      </button>
      {name && <input type="hidden" name={name} value={current} />}

      {mounted &&
        open &&
        createPortal(
          <div
            ref={panel}
            onKeyDown={onKey}
            className="fixed z-[120] flex animate-[var(--animate-in)] flex-col overflow-hidden rounded-xl border border-line bg-surface"
            style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: pos?.width, maxHeight: pos?.maxH }}
          >
            {withSearch && (
              <div className="border-b border-line p-1.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
                  <input
                    ref={searchRef}
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Rechercher…"
                    className="h-8 w-full rounded-md bg-subtle pl-8 pr-2 text-[13px] outline-none placeholder:text-faint"
                  />
                </div>
              </div>
            )}
            <ul id={listId} role="listbox" className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-1">
              {list.map((o, i) => {
                const sel = o.value === current;
                return (
                  <li
                    key={`${o.value}-${i}`}
                    data-i={i}
                    role="option"
                    aria-selected={sel}
                    aria-disabled={o.disabled}
                    onMouseEnter={() => setActive(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => choose(o)}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[13px]",
                      i === active && !o.disabled && "bg-hover",
                      sel && "font-medium text-accent",
                      o.disabled && "cursor-not-allowed opacity-40",
                      !o.text.trim() && o.value === "" && "text-faint"
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                    {sel && <Check className="h-4 w-4 shrink-0" />}
                  </li>
                );
              })}
              {!list.length && <li className="px-2.5 py-6 text-center text-[13px] text-muted">Aucun résultat</li>}
            </ul>
          </div>,
          document.body
        )}
    </>
  );
}
