"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Minimize2, Minus, Square, X } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";
import { BANNER, CONSOLE_COLORS, CmdEngine, type CmdIO, type CmdState } from "./engine";

type Mode = "loading" | "idle" | "running" | "readLine" | "readKey";
type Editor = { title: string; content: string; save: (text: string) => void } | null;

const MAX_CHARS = 200_000;
const LOCAL_KEY = (u: string) => `academia:cmd:${u}`;

/** Invite de commandes Windows simulée. */
export function CmdTerminal({ username, appKey = "cmd" }: { username: string; appKey?: string }) {
  const toast = useToast();
  const engine = useRef<CmdEngine | null>(null);
  const screen = useRef("");
  const [, setTick] = useState(0);
  const [mode, setMode] = useState<Mode>("loading");
  const [input, setInput] = useState("");
  const [caret, setCaret] = useState(0);
  const [title, setTitle] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>(null);
  const [exited, setExited] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [editor, setEditor] = useState<Editor>(null);
  // Taille du texte : 15 px sur ordinateur, 12 px sur téléphone ; mémorisée par appareil
  const [fontSize, setFontSizeState] = useState(15);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 640px)");
    const apply = () => {
      setNarrow(mq.matches);
      const saved = Number(localStorage.getItem(`academia:cmd:font:${mq.matches ? "m" : "d"}`));
      setFontSizeState(saved >= 9 && saved <= 24 ? saved : mq.matches ? 12 : 15);
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);
  const setFontSize = (fn: (s: number) => number) =>
    setFontSizeState((s) => {
      const v = fn(s);
      try {
        localStorage.setItem(`academia:cmd:font:${narrow ? "m" : "d"}`, String(v));
      } catch {
        /* ignore */
      }
      return v;
    });
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const caretRef = useRef<HTMLSpanElement>(null);
  // Zone réellement visible à l'écran (se réduit quand le clavier du téléphone s'ouvre)
  const [vv, setVv] = useState<{ h: number; top: number } | null>(null);
  useEffect(() => {
    const v = typeof window !== "undefined" ? window.visualViewport : null;
    if (!v) return;
    const on = () => setVv({ h: v.height, top: v.offsetTop });
    on();
    v.addEventListener("resize", on);
    v.addEventListener("scroll", on);
    return () => {
      v.removeEventListener("resize", on);
      v.removeEventListener("scroll", on);
    };
  }, []);
  const cancel = useRef(false);
  const cleared = useRef(false);
  const lineResolver = useRef<((v: string | null) => void) | null>(null);
  const keyResolvers = useRef<((k: string) => void)[]>([]);
  const histIdx = useRef<number | null>(null);
  const tab = useRef<{ list: string[]; i: number; seed: string } | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const raf = useRef<number | null>(null);

  const render = useCallback(() => {
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = null;
      setTick((t) => t + 1);
    });
  }, []);

  /** Écriture à l'écran (gère \r et \n). */
  const write = useCallback(
    (text: string) => {
      let s = screen.current;
      for (const part of text.split(/(\r(?!\n))/)) {
        if (part === "\r") s = s.slice(0, s.lastIndexOf("\n") + 1);
        else s += part;
      }
      if (s.length > MAX_CHARS) s = s.slice(s.length - MAX_CHARS + 20_000).replace(/^[^\n]*\n/, "");
      screen.current = s;
      render();
    },
    [render]
  );

  /* ─────────────── Sauvegarde ─────────────── */
  const persist = useCallback(() => {
    const e = engine.current;
    if (!e || !e.dirty) return;
    e.dirty = false;
    const state = e.serialize();
    try {
      localStorage.setItem(LOCAL_KEY(username), JSON.stringify(state));
    } catch {
      /* stockage plein */
    }
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      api(`/api/apps/${appKey}/state`, { method: "PUT", body: { data: state }, invalidate: false }).catch(() => {
        /* hors ligne : la copie locale suffit, nouvel essai à la prochaine commande */
        if (engine.current) engine.current.dirty = true;
      });
    }, 1200);
  }, [appKey, username]);

  /* ─────────────── Chargement ─────────────── */
  useEffect(() => {
    let alive = true;
    (async () => {
      let state: CmdState | null = null;
      try {
        const r = await api<{ data: CmdState | null }>(`/api/apps/${appKey}/state`);
        state = r.data;
      } catch {
        /* hors ligne */
      }
      if (!state) {
        try {
          state = JSON.parse(localStorage.getItem(LOCAL_KEY(username)) || "null");
        } catch {
          state = null;
        }
      }
      if (!alive) return;
      const e = new CmdEngine(username, state);
      engine.current = e;
      setTitle(e.title);
      setColor(e.color);
      screen.current = BANNER + "\n";
      setMode("idle");
      render();
    })();
    return () => {
      alive = false;
    };
  }, [appKey, username, render]);

  // Sauvegarde à la fermeture de la page
  useEffect(() => {
    const f = () => {
      const e = engine.current;
      if (!e) return;
      try {
        localStorage.setItem(LOCAL_KEY(username), JSON.stringify(e.serialize()));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("pagehide", f);
    return () => {
      window.removeEventListener("pagehide", f);
      f();
    };
  }, [username]);

  /* ─────────────── E/S du moteur ─────────────── */
  const io: CmdIO = {
    write,
    clear: () => {
      screen.current = "";
      cleared.current = true;
      render();
    },
    readLine: () =>
      new Promise((resolve) => {
        lineResolver.current = resolve;
        setInput("");
        setCaret(0);
        setMode("readLine");
      }),
    readKey: () =>
      new Promise((resolve) => {
        keyResolvers.current.push(resolve);
        setMode((m) => (m === "running" ? "readKey" : m));
      }),
    setTitle: (t) => setTitle(t || null),
    setColor: (c) => setColor(c),
    exit: () => setExited(true),
    openEditor: (opts) => setEditor(opts),
    notify: (m) => toast.info(m),
    cancelled: () => cancel.current,
    resetCancel: () => {
      cancel.current = false;
    },
  };
  const ioRef = useRef(io);
  ioRef.current = io;

  const runLine = async (line: string) => {
    const e = engine.current;
    if (!e) return;
    write(e.prompt() + line + "\n");
    setInput("");
    setCaret(0);
    histIdx.current = null;
    tab.current = null;
    if (!line.trim()) return;
    setMode("running");
    cleared.current = false;
    try {
      await e.run(line, ioRef.current);
    } catch (err) {
      write(`\n[Simulateur] Erreur interne : ${(err as Error).message}\n`);
    }
    if (!cleared.current) write("\n");
    keyResolvers.current = [];
    lineResolver.current = null;
    setMode("idle");
    persist();
  };

  /* ─────────────── Clavier ─────────────── */
  const syncCaret = () => requestAnimationFrame(() => setCaret(inputRef.current?.selectionStart ?? 0));

  const onKeyDown = (ev: React.KeyboardEvent<HTMLInputElement>) => {
    const e = engine.current;
    if (!e) return;
    const ctrl = ev.ctrlKey || ev.metaKey;

    // Attente d'une touche (pause, timeout…)
    if (keyResolvers.current.length && (mode === "readKey" || mode === "running")) {
      if (["Shift", "Control", "Alt", "Meta"].includes(ev.key)) return;
      ev.preventDefault();
      const k = ctrl && ev.key.toLowerCase() === "c" ? "^C" : ev.key;
      if (k === "^C") cancel.current = true;
      const rs = keyResolvers.current;
      keyResolvers.current = [];
      rs.forEach((r) => r(k));
      setMode("running");
      return;
    }

    if (ctrl && ev.key.toLowerCase() === "c" && !(inputRef.current && inputRef.current.selectionStart !== inputRef.current.selectionEnd)) {
      ev.preventDefault();
      if (mode === "running") {
        cancel.current = true;
        return;
      }
      if (mode === "readLine") {
        write(input + "^C\n");
        const r = lineResolver.current;
        lineResolver.current = null;
        cancel.current = true;
        setMode("running");
        r?.(null);
        return;
      }
      write(e.prompt() + input + "^C\n");
      setInput("");
      setCaret(0);
      return;
    }
    if (mode === "running") {
      ev.preventDefault();
      return;
    }
    if (ctrl && ev.key.toLowerCase() === "z" && mode === "readLine") {
      ev.preventDefault();
      setInput((v) => v + "^Z");
      return;
    }

    if (ev.key === "Enter") {
      ev.preventDefault();
      if (mode === "readLine") {
        write(input + "\n");
        const r = lineResolver.current;
        lineResolver.current = null;
        setMode("running");
        setInput("");
        setCaret(0);
        r?.(input);
        return;
      }
      runLine(input);
      return;
    }
    if (mode !== "idle") {
      syncCaret();
      return;
    }
    if (ev.key === "ArrowUp" || ev.key === "ArrowDown") {
      ev.preventDefault();
      const h = e.history;
      if (!h.length) return;
      let i = histIdx.current ?? h.length;
      i = ev.key === "ArrowUp" ? Math.max(0, i - 1) : Math.min(h.length, i + 1);
      histIdx.current = i;
      const v = h[i] ?? "";
      setInput(v);
      setCaret(v.length);
      requestAnimationFrame(() => inputRef.current?.setSelectionRange(v.length, v.length));
      return;
    }
    if (ev.key === "Tab") {
      ev.preventDefault();
      let t = tab.current;
      if (!t || t.list[t.i] !== input) {
        const list = e.completions(input);
        if (!list.length) return;
        t = { list, i: ev.shiftKey ? list.length - 1 : 0, seed: input };
      } else {
        t.i = (t.i + (ev.shiftKey ? -1 : 1) + t.list.length) % t.list.length;
      }
      tab.current = t;
      const v = t.list[t.i];
      setInput(v);
      setCaret(v.length);
      requestAnimationFrame(() => inputRef.current?.setSelectionRange(v.length, v.length));
      return;
    }
    if (ev.key === "Escape") {
      ev.preventDefault();
      setInput("");
      setCaret(0);
      return;
    }
    syncCaret();
  };

  // Défilement automatique en bas
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
    // La saisie invisible suit le curseur : quand le clavier s'ouvre, le navigateur
    // fait défiler jusqu'à elle, donc jusqu'à la ligne de commande (et pas tout en bas).
    const c = caretRef.current;
    const inp = inputRef.current;
    if (c && inp) {
      inp.style.top = `${c.offsetTop}px`;
      inp.style.left = `${Math.min(c.offsetLeft, Math.max(0, (el?.scrollWidth ?? 0) - 2))}px`;
    }
    // La ligne de commande reste visible pendant la saisie
    if (!minimized && c && document.activeElement === inp) c.scrollIntoView({ block: "nearest", inline: "nearest" });
  });

  const focus = () => {
    if (window.getSelection()?.toString()) return; // laisser copier le texte sélectionné
    inputRef.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (mode !== "loading" && !editor) inputRef.current?.focus({ preventScroll: true });
  }, [mode, editor]);

  const restart = () => {
    const e = engine.current;
    setExited(false);
    setMinimized(false);
    screen.current = BANNER + "\n";
    if (e) {
      e.cwd = ["Users", e.username];
      e.echoOn = true;
    }
    render();
    setTimeout(() => inputRef.current?.focus(), 20);
  };

  const resetDisk = () => {
    const e = engine.current;
    if (!e) return;
    e.reset();
    setColor(null);
    setTitle(null);
    screen.current = BANNER + "\n";
    persist();
    render();
    toast.success("Disque virtuel réinitialisé");
  };

  const bg = CONSOLE_COLORS[parseInt(color?.[0] ?? "0", 16)];
  const fg = CONSOLE_COLORS[parseInt(color?.[1] ?? "7", 16)];
  const windowTitle = title || (engine.current ? "Invite de commandes" : "C:\\WINDOWS\\system32\\cmd.exe");
  const promptText = mode === "idle" && engine.current ? engine.current.prompt() : "";
  const showInput = mode === "idle" || mode === "readLine";
  const before = input.slice(0, caret);
  const at = input.slice(caret, caret + 1) || " ";
  const after = input.slice(caret + 1);

  if (exited)
    return (
      <div className="grid h-[520px] place-items-center rounded-xl border border-dashed border-line text-center">
        <div>
          <p className="text-sm text-muted">L’invite de commandes a été fermée.</p>
          <button onClick={restart} className="mt-3 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-fg">
            Ouvrir une nouvelle invite de commandes
          </button>
        </div>
      </div>
    );

  return (
    <div className="cmd-root space-y-3">
      <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
        <span className="mr-auto hidden text-muted md:inline">
          Astuces : <kbd className="rounded border border-line px-1">Tab</kbd> complète les noms, <kbd className="rounded border border-line px-1">↑</kbd>{" "}
          <kbd className="rounded border border-line px-1">↓</kbd> l’historique, <kbd className="rounded border border-line px-1">Ctrl+C</kbd> interrompt.
        </span>
        <button onClick={() => setFontSize((s) => Math.max(9, s - 1))} className="rounded-md border border-line px-2 py-1 hover:bg-hover" title="Réduire le texte">
          A−
        </button>
        <button onClick={() => setFontSize((s) => Math.min(24, s + 1))} className="rounded-md border border-line px-2 py-1 hover:bg-hover" title="Agrandir le texte">
          A+
        </button>
        <span className="tabular text-faint">{fontSize} px</span>
        <button onClick={resetDisk} className="rounded-md border border-line px-2 py-1 text-muted hover:bg-hover hover:text-fg">
          Réinitialiser<span className="hidden sm:inline"> le disque</span>
        </button>
      </div>

      <div
        className={cn(
          "overflow-hidden border border-[#3c3c3c] bg-[#0C0C0C]",
          maximized ? "fixed inset-x-0 top-0 z-[120] flex h-dvh flex-col" : "relative rounded-lg"
        )}
        style={maximized && vv ? { top: vv.top, height: vv.h } : undefined}
      >
        {/* Barre de titre façon Windows 10 */}
        <div className="flex h-8 shrink-0 select-none items-center bg-white text-[12px] text-black dark:bg-[#1f1f1f] dark:text-white">
          <CmdIcon />
          <span className="ml-2 min-w-0 truncate">{windowTitle}</span>
          <div className="ml-auto flex h-full">
            <button onClick={() => setMinimized((m) => !m)} className="grid h-full w-11 place-items-center hover:bg-black/10 dark:hover:bg-white/10" title="Réduire">
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button onClick={() => setMaximized((m) => !m)} className="grid h-full w-11 place-items-center hover:bg-black/10 dark:hover:bg-white/10" title={maximized ? "Niveau inférieur" : "Agrandir"}>
              {maximized ? <Minimize2 className="h-3.5 w-3.5" /> : <Square className="h-3 w-3" />}
            </button>
            <button onClick={() => setExited(true)} className="grid h-full w-11 place-items-center hover:bg-[#e81123] hover:text-white" title="Fermer">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {!minimized && (
          <div
            ref={scrollRef}
            onClick={focus}
            className={cn(
              "cmd-scroll relative cursor-text overflow-y-auto px-1.5 py-1",
              // Téléphone : pas de retour à la ligne forcé (comme une vraie console), défilement horizontal
              narrow && "overflow-x-auto",
              maximized ? "min-h-0 flex-1" : "h-[min(540px,68dvh)]"
            )}
            style={{
              background: bg,
              color: fg,
              ["--cmd-fg" as string]: fg,
              // Polices à chasse fixe présentes sur Windows, macOS, Android et Linux (pas de Courier, trop large)
              fontFamily: '"Cascadia Mono", Consolas, "Lucida Console", ui-monospace, "SF Mono", Menlo, "Roboto Mono", "Droid Sans Mono", "DejaVu Sans Mono", "Noto Sans Mono", monospace',
              fontSize,
              lineHeight: 1.3,
              ...(!maximized && vv ? { maxHeight: Math.max(160, vv.h - 120) } : null),
              letterSpacing: 0,
            }}
          >
            {mode === "loading" ? (
              <span className="opacity-60">Démarrage…</span>
            ) : (
              <pre className={cn("m-0", narrow ? "w-max min-w-full whitespace-pre" : "whitespace-pre-wrap break-all")} style={{ font: "inherit", letterSpacing: "inherit" }}>
                {screen.current}
                {showInput && (
                  <>
                    {promptText}
                    {before}
                    <span ref={caretRef} className="cmd-caret">
                      {at}
                    </span>
                    {after}
                  </>
                )}
                {mode === "running" && <span className="cmd-caret"> </span>}
              </pre>
            )}
            {/* Saisie réelle (invisible) : clavier physique et mobile */}
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setCaret(e.target.selectionStart ?? e.target.value.length);
                tab.current = null;
              }}
              onKeyDown={onKeyDown}
              onKeyUp={() => setCaret(inputRef.current?.selectionStart ?? 0)}
              onSelect={() => setCaret(inputRef.current?.selectionStart ?? 0)}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              aria-label="Saisie de commande"
              className="pointer-events-none absolute left-0 top-0 h-4 w-px opacity-0"
            />
          </div>
        )}

        {/* Touches absentes des claviers de téléphone */}
        {narrow && !minimized && mode !== "loading" && (
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto border-t border-white/10 bg-[#1b1b1b] px-2 py-1.5">
            {[
              { label: "Tab", key: "Tab" },
              { label: "↑", key: "ArrowUp" },
              { label: "↓", key: "ArrowDown" },
              { label: "Échap", key: "Escape" },
              { label: "Ctrl+C", key: "c", ctrl: true },
              { label: "cls", text: "cls" },
              { label: "dir", text: "dir" },
              { label: "cd ..", text: "cd .." },
            ].map((b) => (
              <button
                key={b.label}
                // Garder le clavier ouvert : on n'enlève pas le focus de la saisie
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => {
                  inputRef.current?.focus();
                  if (b.text) {
                    if (mode === "idle") runLine(b.text);
                    return;
                  }
                  onKeyDown({
                    key: b.key!,
                    ctrlKey: !!b.ctrl,
                    metaKey: false,
                    shiftKey: false,
                    preventDefault: () => {},
                  } as unknown as React.KeyboardEvent<HTMLInputElement>);
                }}
                className="shrink-0 rounded-md border border-white/15 bg-white/5 px-2.5 py-1 font-mono text-xs text-white/85 active:bg-white/20"
              >
                {b.label}
              </button>
            ))}
          </div>
        )}

        {editor && <Notepad editor={editor} onClose={() => setEditor(null)} onSaved={() => persist()} />}
      </div>
    </div>
  );
}

/** Bloc-notes minimal (ouvert par « notepad fichier.txt »). */
function Notepad({ editor, onClose, onSaved }: { editor: NonNullable<Editor>; onClose: () => void; onSaved: () => void }) {
  const [text, setText] = useState(editor.content);
  const [ask, setAsk] = useState(false);
  const dirty = text !== editor.content;
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const save = () => {
    editor.save(text);
    editor.content = text;
    onSaved();
  };
  const close = () => (dirty ? setAsk(true) : onClose());
  return (
    <div className="absolute inset-x-6 bottom-6 top-12 z-10 flex flex-col overflow-hidden border border-[#a0a0a0] bg-white text-black">
      <div className="flex h-8 items-center border-b border-[#e5e5e5] px-2 text-[12px]">
        <span>
          {dirty ? "*" : ""}
          {editor.title}
        </span>
        <button onClick={close} className="ml-auto grid h-8 w-10 place-items-center hover:bg-[#e81123] hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex gap-4 border-b border-[#e5e5e5] px-2 py-1 text-[12px]">
        <button onClick={save} className="hover:underline">
          Fichier › Enregistrer (Ctrl+S)
        </button>
        <button onClick={close} className="hover:underline">
          Quitter
        </button>
      </div>
      <textarea
        ref={ref}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
            e.preventDefault();
            save();
          }
          if (e.key === "Escape") close();
        }}
        spellCheck={false}
        className="flex-1 resize-none p-2 font-mono text-[14px] outline-none"
        style={{ fontFamily: 'Consolas, "Lucida Console", monospace' }}
      />
      <div className="border-t border-[#e5e5e5] px-2 py-0.5 text-right text-[11px] text-[#555]">Windows (CRLF) · UTF-8</div>
      {ask && (
        <div className="absolute inset-0 grid place-items-center bg-black/20">
          <div className="w-[min(20rem,calc(100%-24px))] border border-[#a0a0a0] bg-white p-4 text-[13px]">
            <p className="font-medium text-[#003399]">Bloc-notes</p>
            <p className="mt-2">Voulez-vous enregistrer les modifications de {editor.title.replace(" - Bloc-notes", "")} ?</p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => {
                  save();
                  onClose();
                }}
                className="border border-[#0078d7] bg-[#e5f1fb] px-3 py-1"
              >
                Enregistrer
              </button>
              <button onClick={onClose} className="border border-[#adadad] bg-[#e1e1e1] px-3 py-1">
                Ne pas enregistrer
              </button>
              <button onClick={() => setAsk(false)} className="border border-[#adadad] bg-[#e1e1e1] px-3 py-1">
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CmdIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" className="ml-2 shrink-0" aria-hidden>
      <rect x="0.5" y="1.5" width="15" height="13" fill="#0C0C0C" stroke="#7a7a7a" />
      <rect x="0.5" y="1.5" width="15" height="2.5" fill="#cfcfcf" />
      <path d="M3 7 L5.5 9 L3 11" stroke="#fff" strokeWidth="1.2" fill="none" />
      <path d="M7 11 H11" stroke="#fff" strokeWidth="1.2" />
    </svg>
  );
}
