"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { CheckCircle2, AlertTriangle, Info, X, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

type Kind = "success" | "error" | "info" | "warning";
type Toast = { id: number; kind: Kind; title: string; description?: string };

const Ctx = createContext<{
  toast: (kind: Kind, title: string, description?: string) => void;
}>({ toast: () => {} });

let n = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const toast = useCallback((kind: Kind, title: string, description?: string) => {
    const id = ++n;
    setItems((x) => [...x.slice(-4), { id, kind, title, description }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), kind === "error" ? 6000 : 3500);
  }, []);
  const icon = {
    success: <CheckCircle2 className="h-5 w-5 text-success-500" />,
    error: <XCircle className="h-5 w-5 text-red-500" />,
    info: <Info className="h-5 w-5 text-brand-500" />,
    warning: <AlertTriangle className="h-5 w-5 text-amber-500" />,
  };
  return (
    <Ctx.Provider value={{ toast }}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[360px] max-w-[calc(100vw-32px)] flex-col gap-2">
        {items.map((t) => (
          <div
            key={t.id}
            className={cn("card pointer-events-auto flex animate-[var(--animate-slide)] items-start gap-3 px-4 py-3")}
          >
            {icon[t.kind]}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{t.title}</p>
              {t.description && <p className="mt-0.5 text-xs text-muted">{t.description}</p>}
            </div>
            <button onClick={() => setItems((x) => x.filter((y) => y.id !== t.id))} className="text-faint hover:text-fg">
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast() {
  const { toast } = useContext(Ctx);
  return {
    success: (t: string, d?: string) => toast("success", t, d),
    error: (t: string, d?: string) => toast("error", t, d),
    info: (t: string, d?: string) => toast("info", t, d),
    warning: (t: string, d?: string) => toast("warning", t, d),
  };
}
