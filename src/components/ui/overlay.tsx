"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Loader2, X } from "lucide-react";
import { useAsyncAction } from "./button";
import { cn } from "@/lib/utils";

function usePortal() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}

function useEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const f = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [open, onClose]);
}

/* ─────────────── Modal ─────────────── */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl" | "full";
}) {
  const mounted = usePortal();
  useEscape(open, onClose);
  useEffect(() => {
    if (!open) return;
    const o = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = o;
    };
  }, [open]);
  if (!mounted || !open) return null;
  const w = { sm: "max-w-md", md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl", full: "max-w-[min(1200px,96vw)]" }[size];
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto p-4 sm:pt-[8vh]">
      <div className="fixed inset-0 bg-slate-950/40 backdrop-blur-[2px]" onClick={onClose} />
      <div role="dialog" aria-modal className={cn("card relative z-10 w-full animate-[var(--animate-in)]", w)}>
        {(title || description) && (
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div>
              {title && <h2 className="text-base font-semibold">{title}</h2>}
              {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
            </div>
            <button onClick={onClose} className="rounded-lg p-1 text-muted hover:bg-hover hover:text-fg">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-line bg-subtle/60 px-5 py-3 rounded-b-2xl">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

/* ─────────────── Drawer (panneau latéral, ex. "Customize view") ─────────────── */
export function Drawer({
  open,
  onClose,
  title,
  children,
  footer,
  width = 420,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  const mounted = usePortal();
  useEscape(open, onClose);
  if (!mounted || !open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[70]">
      <div className="absolute inset-0 bg-slate-950/25" onClick={onClose} />
      <aside
        className="absolute right-3 top-3 bottom-3 flex animate-[var(--animate-slide)] flex-col rounded-2xl border border-line bg-surface"
        style={{ width: `min(${width}px, calc(100vw - 24px))` }}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-base font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded-lg border border-line p-1 text-muted hover:bg-hover hover:text-fg">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </aside>
    </div>,
    document.body
  );
}

/* ─────────────── Popover ancré (portail + position fixe) ─────────────── */
export function Popover({
  trigger,
  children,
  align = "start",
  width,
  open: controlled,
  onOpenChange,
  className,
}: {
  trigger: (p: { open: boolean; toggle: () => void }) => ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
  align?: "start" | "end";
  width?: number;
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
  className?: string;
}) {
  const [inner, setInner] = useState(false);
  const open = controlled ?? inner;
  const setOpen = useCallback((o: boolean) => (onOpenChange ? onOpenChange(o) : setInner(o)), [onOpenChange]);
  const anchor = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const mounted = usePortal();

  const place = useCallback(() => {
    const a = anchor.current?.getBoundingClientRect();
    const p = panel.current?.getBoundingClientRect();
    if (!a) return;
    const pw = Math.min(p?.width ?? width ?? 220, window.innerWidth - 16);
    const ph = p?.height ?? 200;
    let left = align === "end" ? a.right - pw : a.left;
    left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
    let top = a.bottom + 6;
    if (top + ph > window.innerHeight - 8 && a.top - ph - 6 > 8) top = a.top - ph - 6;
    setPos({ top, left });
  }, [align, width]);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    const raf = requestAnimationFrame(place);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || anchor.current?.contains(t)) return;
      setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open, setOpen]);

  const close = () => setOpen(false);
  return (
    <>
      <span ref={anchor} className="inline-flex">
        {trigger({ open, toggle: () => setOpen(!open) })}
      </span>
      {mounted &&
        open &&
        createPortal(
          <div
            ref={panel}
            className={cn("fixed z-[90] animate-[var(--animate-in)] rounded-xl border border-line bg-surface p-1", className)}
            style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: width ? `min(${width}px, calc(100vw - 16px))` : undefined, maxWidth: "calc(100vw - 16px)" }}
          >
            {typeof children === "function" ? children(close) : children}
          </div>,
          document.body
        )}
    </>
  );
}

export function MenuItem({
  children,
  icon,
  onClick,
  danger,
  disabled,
  shortcut,
  active,
}: {
  children: ReactNode;
  icon?: ReactNode;
  /** Si la fonction renvoie une promesse, l'élément affiche un spinner jusqu'à sa fin. */
  onClick?: () => unknown;
  danger?: boolean;
  disabled?: boolean;
  shortcut?: ReactNode;
  active?: boolean;
}) {
  const { busy, run } = useAsyncAction(onClick);
  return (
    <button
      type="button"
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      onClick={() => run()}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition disabled:opacity-40",
        danger ? "text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10" : "text-fg hover:bg-hover",
        active && "bg-accent-soft text-accent"
      )}
    >
      {busy ? (
        <Loader2 className="h-4 w-4 animate-spin text-muted" />
      ) : (
        icon && <span className="text-muted [&>svg]:h-4 [&>svg]:w-4">{icon}</span>
      )}
      <span className="flex-1 truncate">{children}</span>
      {shortcut && <span className="text-xs text-faint">{shortcut}</span>}
    </button>
  );
}

export function MenuSeparator() {
  return <div className="my-1 h-px bg-line" />;
}
export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-faint">{children}</div>;
}

/* ─────────────── Confirmation ─────────────── */
type ConfirmOpts = { title: string; message?: ReactNode; confirmLabel?: string; danger?: boolean };
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setState({ ...o, resolve })), []);
  const done = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      <Modal
        open={!!state}
        onClose={() => done(false)}
        size="sm"
        title={state?.title}
        footer={
          <>
            <button className="h-9 rounded-lg border border-line bg-surface px-3.5 text-sm font-medium hover:bg-hover" onClick={() => done(false)}>
              Annuler
            </button>
            <button
              autoFocus
              className={cn(
                "h-9 rounded-lg px-3.5 text-sm font-medium text-white",
                state?.danger ? "bg-red-600 hover:bg-red-700" : "bg-primary hover:bg-primary-hover"
              )}
              onClick={() => done(true)}
            >
              {state?.confirmLabel || "Confirmer"}
            </button>
          </>
        }
      >
        <div className="text-sm text-muted">{state?.message}</div>
      </Modal>
    </ConfirmCtx.Provider>
  );
}
export const useConfirm = () => useContext(ConfirmCtx);
