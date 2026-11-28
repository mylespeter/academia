"use client";

import { Camera, ClipboardPaste, Copy, Eye, Keyboard, Lock, Maximize, Monitor, MousePointerClick, ScanEye } from "lucide-react";
import { Input, Switch } from "@/components/ui/form";
import { cn } from "@/lib/utils";

export type AntiCheat = {
  block_copy?: boolean;
  block_paste?: boolean;
  block_context_menu?: boolean;
  block_shortcuts?: boolean;
  detect_tab_switch?: boolean;
  detect_resize?: boolean;
  require_fullscreen?: boolean;
  camera?: boolean;
  camera_interval_sec?: number;
  max_violations?: number;
  one_question_per_page?: boolean;
  lock_navigation?: boolean;
};

export const AC_OPTIONS: { key: keyof AntiCheat; label: string; desc: string; icon: React.ReactNode }[] = [
  { key: "block_copy", label: "Bloquer copier / couper", desc: "Désactive Ctrl+C, Ctrl+X et la sélection de texte", icon: <Copy /> },
  { key: "block_paste", label: "Bloquer le coller", desc: "Empêche de coller du texte dans les réponses", icon: <ClipboardPaste /> },
  { key: "block_context_menu", label: "Bloquer le clic droit", desc: "Désactive le menu contextuel", icon: <MousePointerClick /> },
  { key: "block_shortcuts", label: "Bloquer les raccourcis", desc: "Impression, sauvegarde, outils développeur (F12)…", icon: <Keyboard /> },
  { key: "detect_tab_switch", label: "Détecter les changements d'onglet", desc: "Chaque sortie de la page compte comme une infraction", icon: <ScanEye /> },
  { key: "detect_resize", label: "Détecter le redimensionnement", desc: "Signale la réduction de la fenêtre / écran partagé", icon: <Monitor /> },
  { key: "require_fullscreen", label: "Plein écran obligatoire", desc: "Le test se bloque tant que le plein écran n'est pas réactivé", icon: <Maximize /> },
  { key: "camera", label: "Surveillance caméra", desc: "Captures périodiques de la webcam, visibles par l'enseignant", icon: <Camera /> },
  { key: "one_question_per_page", label: "Une question par page", desc: "Affichage question par question", icon: <Eye /> },
  { key: "lock_navigation", label: "Navigation verrouillée", desc: "Impossible de revenir aux questions précédentes", icon: <Lock /> },
];

export const AC_PRESETS: { id: string; label: string; desc: string; value: AntiCheat }[] = [
  { id: "none", label: "Aucune", desc: "Test libre", value: { max_violations: 0 } },
  {
    id: "standard",
    label: "Standard",
    desc: "Copier/coller bloqués, onglets surveillés",
    value: { block_copy: true, block_paste: true, block_context_menu: true, detect_tab_switch: true, max_violations: 0 },
  },
  {
    id: "strict",
    label: "Stricte",
    desc: "Plein écran, caméra, dépôt auto après 5 infractions",
    value: {
      block_copy: true,
      block_paste: true,
      block_context_menu: true,
      block_shortcuts: true,
      detect_tab_switch: true,
      detect_resize: true,
      require_fullscreen: true,
      camera: true,
      camera_interval_sec: 60,
      max_violations: 5,
    },
  },
];

export const activeRules = (ac: AntiCheat) => AC_OPTIONS.filter((o) => Boolean(ac[o.key])).length;

/** Liste d'interrupteurs anti-triche (chaque option est désactivable). */
export function AntiCheatPanel({ value, onChange, compact }: { value: AntiCheat; onChange: (v: AntiCheat) => void; compact?: boolean }) {
  return (
    <div className="space-y-4">
      <div>
        <div className="mb-2 text-xs font-medium text-muted">Préréglages</div>
        <div className="grid gap-2 sm:grid-cols-3">
          {AC_PRESETS.map((p) => {
            const on = AC_OPTIONS.every((o) => Boolean(p.value[o.key]) === Boolean(value[o.key])) && (p.value.max_violations ?? 0) === (value.max_violations ?? 0);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onChange({ camera_interval_sec: 60, ...p.value })}
                className={cn("rounded-lg border px-3 py-2 text-left transition", on ? "border-brand-500 bg-accent-soft" : "border-line hover:bg-hover")}
              >
                <div className="text-sm font-medium">{p.label}</div>
                <div className="text-xs text-muted">{p.desc}</div>
              </button>
            );
          })}
        </div>
      </div>
      <div className={cn("divide-y divide-line rounded-xl border border-line", compact && "grid divide-y-0 sm:grid-cols-2")}>
        {AC_OPTIONS.map((x) => (
          <div key={x.key} className={cn("flex items-center gap-3 px-4 py-3", compact && "border-b border-line sm:odd:border-r")}>
            <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg [&>svg]:h-4 [&>svg]:w-4", value[x.key] ? "bg-accent-soft text-accent" : "bg-hover text-faint")}>{x.icon}</span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{x.label}</div>
              {!compact && <div className="text-xs text-muted">{x.desc}</div>}
            </div>
            <Switch checked={Boolean(value[x.key])} onChange={(v) => onChange({ ...value, [x.key]: v })} />
          </div>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className={cn("flex items-center gap-3 rounded-xl border border-line px-4 py-3 text-sm", !value.camera && "opacity-50")}>
          <span className="flex-1">
            Capture caméra toutes les
          </span>
          <Input
            type="number"
            min={10}
            max={600}
            disabled={!value.camera}
            value={value.camera_interval_sec ?? 60}
            onChange={(e) => onChange({ ...value, camera_interval_sec: Number(e.target.value) })}
            className="h-8 w-20"
          />
          <span className="text-muted">s</span>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-line px-4 py-3 text-sm">
          <span className="flex-1">
            Dépôt automatique après
            <span className="block text-xs text-muted">0 = jamais</span>
          </span>
          <Input type="number" min={0} max={100} value={value.max_violations ?? 0} onChange={(e) => onChange({ ...value, max_violations: Number(e.target.value) })} className="h-8 w-20" />
          <span className="text-muted">infr.</span>
        </div>
      </div>
    </div>
  );
}
