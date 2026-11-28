import { AppWindow, Terminal } from "lucide-react";
import type { AppDef } from "@/lib/apps";

/** Icône d'une application du catalogue. */
export function AppIcon({ app, size = 44 }: { app: Pick<AppDef, "icon" | "color">; size?: number }) {
  const Icon = app.icon === "terminal" ? Terminal : AppWindow;
  return (
    <span className="grid shrink-0 place-items-center rounded-xl text-white" style={{ width: size, height: size, background: app.color }}>
      <Icon style={{ width: size * 0.5, height: size * 0.5 }} />
    </span>
  );
}
