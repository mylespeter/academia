"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "@/lib/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CameraOff,
  Check,
  CheckCircle2,
  Clock,
  CloudOff,
  Download,
  FileUp,
  Loader2,
  Maximize,
  Paperclip,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  WifiOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/overlay";
import { Spinner } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { LogoMark } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { AnswerView, QuestionAttachment, type AttemptPayload, type AttemptQuestion } from "@/components/exam/answer-view";
import { api, ApiError, navStart } from "@/lib/client";
import { cn, fileSize, fmtDateTime, fmtScore } from "@/lib/utils";
import { FileChip } from "@/components/file-icon";

type Settings = {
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

const RULES: { key: keyof Settings; label: string }[] = [
  { key: "block_copy", label: "Copier / couper désactivé" },
  { key: "block_paste", label: "Coller désactivé" },
  { key: "block_context_menu", label: "Clic droit désactivé" },
  { key: "block_shortcuts", label: "Raccourcis clavier bloqués" },
  { key: "detect_tab_switch", label: "Changement d'onglet surveillé" },
  { key: "detect_resize", label: "Redimensionnement surveillé" },
  { key: "require_fullscreen", label: "Plein écran obligatoire" },
  { key: "camera", label: "Caméra activée (captures périodiques)" },
  { key: "lock_navigation", label: "Pas de retour aux questions précédentes" },
];

/** Copie de secours toutes les 2 min 30 (+ 0 à 60 s selon l'étudiant). */
const BACKUP_MS = 150_000;
const VIOLATIONS = new Set(["copy", "cut", "paste", "context_menu", "tab_switch", "blur", "resize", "fullscreen_exit", "shortcut", "devtools", "print", "camera_lost", "camera_denied"]);

export function TakeExam({ attemptId, studentName }: { attemptId: string; studentName: string }) {
  const toast = useToast();
  const router = useRouter();
  const [data, setData] = useState<AttemptPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [files, setFiles] = useState<Record<string, string>>({});
  const [started, setStarted] = useState(false);
  const [page, setPage] = useState(0);
  const [maxPage, setMaxPage] = useState(0);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [violations, setViolations] = useState(0);
  const [fsLost, setFsLost] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [camState, setCamState] = useState<"off" | "on" | "denied">("off");
  const [online, setOnline] = useState(true);
  const [queuedSubmit, setQueuedSubmit] = useState<null | "submit" | "timeout">(null);
  const offset = useRef(0);
  const pending = useRef<Record<string, unknown>>({});
  const submittingRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const finished = useRef(false);

  const load = useCallback(async () => {
    try {
      const d = await api<AttemptPayload>(`/api/attempts/${attemptId}`);
      offset.current = new Date(d.server_now).getTime() - Date.now();
      setData(d);
      setViolations(d.violations);
      const a: Record<string, unknown> = {};
      const f: Record<string, string> = {};
      d.questions.forEach((q) => {
        if (q.answer !== null && q.answer !== undefined) a[q.id] = q.answer;
        if (q.file_name) f[q.id] = q.file_name;
      });
      // Récupération d'une sauvegarde locale plus récente (coupure réseau)
      try {
        const local = JSON.parse(localStorage.getItem(`attempt:${attemptId}`) || "{}");
        Object.assign(a, local);
        if (Object.keys(local).length) pending.current = { ...local };
      } catch {
        /* ignore */
      }
      setAnswers(a);
      setFiles(f);
      if (d.status !== "in_progress") finished.current = true;
    } catch (e) {
      setError((e as Error).message);
    }
  }, [attemptId]);

  useEffect(() => {
    load();
  }, [load]);

  const settings: Settings = (data?.settings as Settings) || {};
  const settingsRef = useRef<Settings>(settings);
  settingsRef.current = settings;
  const inProgress = data?.status === "in_progress";
  const deadline = data?.deadline_at ? new Date(data.deadline_at).getTime() : null;
  const remaining = deadline ? Math.max(0, deadline - (now + offset.current)) : null;

  /* ───────── Test « d'abord dans le navigateur » ─────────
   * Tout se passe sur l'appareil : chaque réponse et chaque événement de surveillance est écrit
   * dans le navigateur (localStorage), sans appel au serveur.
   *  - Copie de secours : une seule requête toutes les ~2 min 30 (réponses modifiées + journal),
   *    pour ne rien perdre si l'appareil tombe en panne et pouvoir reprendre ailleurs.
   *  - Dépôt : une seule requête avec la copie complète.
   * Sans réseau, rien n'est perdu : les envois repartent dès le retour de la connexion.
   * 700 étudiants pendant 1 h ≈ 15 000 requêtes au lieu de ~200 000.
   */
  const inFlight = useRef(false);
  const lastBackup = useRef(Date.now());
  /** Décalage propre à chaque étudiant : les copies de secours de toute la salle ne partent pas en même temps. */
  const jitter = useRef(Math.floor(Math.random() * 60_000));
  const localKey = `attempt:${attemptId}`;
  const submitKey = `attempt:${attemptId}:submit`;
  const eventsKey = `attempt:${attemptId}:events`;
  const eventQueue = useRef<{ type: string; detail?: unknown; at: number }[]>([]);
  const answersRef = useRef<Record<string, unknown>>({});
  answersRef.current = answers;

  const persistEvents = useCallback(() => {
    try {
      if (eventQueue.current.length) localStorage.setItem(eventsKey, JSON.stringify(eventQueue.current));
      else localStorage.removeItem(eventsKey);
    } catch {
      /* ignore */
    }
  }, [eventsKey]);

  // Reprise du journal resté sur l'appareil (page rechargée)
  useEffect(() => {
    try {
      const q = JSON.parse(localStorage.getItem(eventsKey) || "[]");
      if (Array.isArray(q) && q.length && !eventQueue.current.length) eventQueue.current = q;
    } catch {
      /* ignore */
    }
  }, [eventsKey]);

  const submitRef = useRef<(reason: "submit" | "timeout" | "violations") => void>(() => {});

  /** Copie de secours : réponses modifiées depuis la dernière copie + journal, en une requête. */
  const backup = useCallback(async () => {
    if (inFlight.current || finished.current) return false;
    const entries = Object.entries(pending.current);
    const events = eventQueue.current.slice();
    if (!entries.length && !events.length) return true;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setOnline(false);
      return false;
    }
    inFlight.current = true;
    pending.current = {};
    setSaveState("saving");
    try {
      const r = await api<{ violations: number; auto_submitted: boolean }>(`/api/attempts/${attemptId}/sync`, {
        invalidate: false,
        body: { answers: entries.map(([question_id, answer]) => ({ question_id, answer: answer ?? null })), events },
      });
      eventQueue.current = eventQueue.current.slice(events.length);
      persistEvents();
      lastBackup.current = Date.now();
      setSaveState("saved");
      setOnline(true);
      setViolations(r.violations);
      if (r.auto_submitted) {
        finished.current = true;
        toast.error("Copie déposée automatiquement", "Nombre maximal d'infractions atteint.");
        submitRef.current("violations"); // envoie quand même la copie complète
      }
      return true;
    } catch (e) {
      // Remise en file (sans écraser une saisie plus récente)
      entries.forEach(([k, v]) => {
        if (!(k in pending.current)) pending.current[k] = v;
      });
      if (e instanceof ApiError && e.status === 409) {
        // Le serveur a clos la tentative (heure limite) : on lui envoie la copie complète
        submitRef.current("timeout");
        return false;
      }
      setSaveState("error");
      if (!(e instanceof ApiError) || e.status >= 500) setOnline(false);
      return false;
    } finally {
      inFlight.current = false;
    }
  }, [attemptId, persistEvents, toast]);

  const setAnswer = (qid: string, v: unknown) => {
    setAnswers((a) => ({ ...a, [qid]: v }));
    pending.current[qid] = v;
    setSaveState("idle");
    try {
      const local = JSON.parse(localStorage.getItem(localKey) || "{}");
      localStorage.setItem(localKey, JSON.stringify({ ...local, [qid]: v }));
    } catch {
      /* ignore */
    }
  };

  // Horloge + copie de secours périodique
  useEffect(() => {
    if (!inProgress || !started) return;
    const t = setInterval(() => {
      setNow(Date.now());
      const waiting = Object.keys(pending.current).length > 0 || eventQueue.current.length > 0;
      // Hors ligne : nouvel essai toutes les 30 s
      const due = Date.now() - lastBackup.current > (online ? BACKUP_MS + jitter.current : 30_000);
      if (waiting && due) {
        lastBackup.current = Date.now();
        backup();
      }
    }, 1000);
    return () => clearInterval(t);
  }, [inProgress, started, backup, online]);

  // Réseau + copie de secours quand la page se ferme ou passe en arrière-plan (au plus une fois par minute)
  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    let lastBeacon = 0;
    const beacon = () => {
      if (finished.current || !navigator.sendBeacon || Date.now() - lastBeacon < 60_000) return;
      const entries = Object.entries(pending.current);
      if (!entries.length && !eventQueue.current.length) return;
      lastBeacon = Date.now();
      const body = JSON.stringify({ answers: entries.map(([question_id, answer]) => ({ question_id, answer: answer ?? null })), events: eventQueue.current });
      navigator.sendBeacon(`/api/attempts/${attemptId}/sync`, new Blob([body], { type: "application/json" }));
    };
    const onHide = () => document.visibilityState === "hidden" && beacon();
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    window.addEventListener("pagehide", beacon);
    document.addEventListener("visibilitychange", onHide);
    if (navigator.onLine === false) setOnline(false);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("pagehide", beacon);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [attemptId]);

  /* ───────── Journal d'infractions (compté sur l'appareil, envoyé avec les copies) ───────── */
  const lastEvent = useRef<Record<string, number>>({});
  const violationsRef = useRef(0);
  violationsRef.current = violations;
  const report = useCallback(
    (type: string, detail?: unknown) => {
      if (finished.current) return;
      const t = Date.now();
      if (lastEvent.current[type] && t - lastEvent.current[type] < 1500) return; // anti-rafale
      lastEvent.current[type] = t;
      eventQueue.current.push({ type, detail, at: t });
      persistEvents();
      if (!VIOLATIONS.has(type)) return;
      const n = violationsRef.current + 1;
      setViolations(n);
      const max = Number(settingsRef.current.max_violations || 0);
      if (max > 0 && n >= max) {
        toast.error("Copie déposée automatiquement", "Nombre maximal d'infractions atteint.");
        submitRef.current("violations");
      } else if (max > 0) {
        toast.warning(`Infraction enregistrée (${n}/${max})`, "Au-delà, votre copie sera déposée automatiquement.");
      }
    },
    [persistEvents, toast]
  );

  /* ───────── Dépôt : la copie complète en une requête ───────── */
  const submit = useCallback(
    async (reason: "submit" | "timeout" | "violations" = "submit") => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      finished.current = true; // plus de copies de secours pendant le dépôt
      try {
        const all = { ...answersRef.current, ...pending.current };
        const r = await api<{ already?: boolean; late_seconds?: number | null }>(`/api/attempts/${attemptId}/submit`, {
          body: {
            reason,
            answers: Object.entries(all).map(([question_id, answer]) => ({ question_id, answer: answer ?? null })),
            events: eventQueue.current,
          },
        });
        pending.current = {};
        eventQueue.current = [];
        setQueuedSubmit(null);
        try {
          localStorage.removeItem(localKey);
          localStorage.removeItem(submitKey);
          localStorage.removeItem(eventsKey);
        } catch {
          /* ignore */
        }
        if (r.late_seconds) toast.warning("Copie reçue en retard", `Elle est arrivée ${Math.ceil(r.late_seconds / 60)} min après l'heure limite. Votre enseignant en est informé.`);
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        streamRef.current?.getTracks().forEach((t) => t.stop());
        await load();
      } catch (e) {
        if (e instanceof ApiError && e.status < 500 && e.status !== 408) {
          finished.current = false;
          toast.error(e.message);
        } else {
          // Pas de réseau : le dépôt est mis en attente et sera envoyé automatiquement
          setQueuedSubmit(reason === "violations" ? "timeout" : reason);
          setOnline(false);
          try {
            localStorage.setItem(submitKey, reason);
          } catch {
            /* ignore */
          }
        }
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
        setConfirmOpen(false);
      }
    },
    [attemptId, load, toast, localKey, submitKey, eventsKey]
  );
  submitRef.current = submit;

  // Dépôt en attente : nouvel essai toutes les 15 s (± quelques secondes) et au retour du réseau
  useEffect(() => {
    if (!queuedSubmit) return;
    const retry = () => !submittingRef.current && submit(queuedSubmit);
    const t = setInterval(retry, 15_000 + Math.floor(Math.random() * 5000));
    window.addEventListener("online", retry);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", retry);
    };
  }, [queuedSubmit, submit]);

  // Reprise d'un dépôt resté en attente (page rechargée hors ligne), ou copie à envoyer
  // après une clôture par le serveur à l'heure limite
  useEffect(() => {
    if (!data) return;
    try {
      const r = localStorage.getItem(submitKey) as "submit" | "timeout" | null;
      const hasLocal = !!localStorage.getItem(localKey);
      if (data.status === "in_progress" && r) setQueuedSubmit(r);
      else if (data.awaiting_copy && (r || hasLocal)) submit("timeout");
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.status, data?.awaiting_copy, submitKey, localKey]);

  // Temps écoulé
  useEffect(() => {
    if (started && inProgress && remaining === 0 && !finished.current) {
      finished.current = true;
      toast.warning("Temps écoulé", "Votre copie est déposée automatiquement.");
      // 0 à 20 s au hasard : les 700 copies n'arrivent pas toutes dans la même seconde
      setTimeout(() => submit("timeout"), Math.floor(Math.random() * 20_000));
    }
  }, [remaining, started, inProgress, submit, toast]);

  /* ───────── Anti-triche ───────── */
  useEffect(() => {
    if (!started || !inProgress) return;
    const s = settings;
    const onCopy = (e: ClipboardEvent) => {
      if (s.block_copy) {
        e.preventDefault();
        report(e.type === "cut" ? "cut" : "copy");
      }
    };
    const onPaste = (e: ClipboardEvent) => {
      if (s.block_paste) {
        e.preventDefault();
        report("paste");
      }
    };
    const onContext = (e: MouseEvent) => {
      if (s.block_context_menu) {
        e.preventDefault();
        report("context_menu");
      }
    };
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      if (s.block_copy && mod && ["c", "x", "a"].includes(k) && !(k === "a" && (e.target as HTMLElement).tagName.match(/INPUT|TEXTAREA/))) {
        e.preventDefault();
        report("copy");
      }
      if (s.block_paste && mod && k === "v") {
        e.preventDefault();
        report("paste");
      }
      if (s.block_shortcuts) {
        if (k === "f12" || (mod && e.shiftKey && ["i", "j", "c"].includes(k)) || (mod && k === "u")) {
          e.preventDefault();
          report("devtools");
        } else if (mod && ["p", "s"].includes(k)) {
          e.preventDefault();
          report(k === "p" ? "print" : "shortcut");
        } else if (k === "printscreen") report("shortcut");
      }
    };
    const onVis = () => {
      if (s.detect_tab_switch && document.visibilityState === "hidden") report("tab_switch");
    };
    let blurT: ReturnType<typeof setTimeout> | null = null;
    const onBlur = () => {
      if (!s.detect_tab_switch) return;
      blurT = setTimeout(() => document.visibilityState === "visible" && !document.hasFocus() && report("blur"), 400);
    };
    const onFocus = () => blurT && clearTimeout(blurT);
    let resizeT: ReturnType<typeof setTimeout> | null = null;
    const onResize = () => {
      if (!s.detect_resize) return;
      if (resizeT) clearTimeout(resizeT);
      resizeT = setTimeout(() => {
        const small = window.innerWidth < screen.availWidth * 0.8 || window.innerHeight < screen.availHeight * 0.7;
        if (small) report("resize", { w: window.innerWidth, h: window.innerHeight });
      }, 600);
    };
    const onFs = () => {
      if (!s.require_fullscreen) return;
      if (!document.fullscreenElement && !finished.current) {
        setFsLost(true);
        report("fullscreen_exit");
      } else setFsLost(false);
    };
    const onSelect = (e: Event) => {
      if (s.block_copy && !(e.target as HTMLElement)?.closest?.("input,textarea")) e.preventDefault();
    };
    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCopy);
    document.addEventListener("paste", onPaste, true);
    document.addEventListener("contextmenu", onContext);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("visibilitychange", onVis);
    document.addEventListener("fullscreenchange", onFs);
    document.addEventListener("selectstart", onSelect);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    window.addEventListener("resize", onResize);
    const before = (e: BeforeUnloadEvent) => {
      if (!finished.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", before);
    return () => {
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCopy);
      document.removeEventListener("paste", onPaste, true);
      document.removeEventListener("contextmenu", onContext);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("visibilitychange", onVis);
      document.removeEventListener("fullscreenchange", onFs);
      document.removeEventListener("selectstart", onSelect);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("beforeunload", before);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, inProgress, report, JSON.stringify(settings)]);

  /* ───────── Caméra ───────── */
  const startCamera = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, facingMode: "user" }, audio: false });
      streamRef.current = stream;
      setCamState("on");
      stream.getVideoTracks()[0].addEventListener("ended", () => {
        setCamState("denied");
        report("camera_lost");
      });
      report("camera_on");
      return true;
    } catch {
      setCamState("denied");
      report("camera_denied");
      return false;
    }
  }, [report]);

  useEffect(() => {
    if (videoRef.current && streamRef.current) videoRef.current.srcObject = streamRef.current;
  }, [camState, started]);

  useEffect(() => {
    if (!started || !inProgress || !settings.camera || camState !== "on") return;
    // Quelques captures seulement (4, à des moments imprévisibles) : chaque capture est un envoi
    const left = data?.deadline_at ? new Date(data.deadline_at).getTime() - (Date.now() + offset.current) : 3600_000;
    const span = Math.max(60_000, Math.min(left, 3 * 3600_000));
    const times = [3000 + Math.random() * 30_000, ...Array.from({ length: 3 }, () => 30_000 + Math.random() * (span - 30_000))];
    const snap = () => {
      const v = videoRef.current;
      if (!v || !v.videoWidth || finished.current) return;
      const c = document.createElement("canvas");
      c.width = 320;
      c.height = Math.round((320 * v.videoHeight) / v.videoWidth);
      c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
      c.toBlob(
        (b) => {
          if (!b) return;
          const fd = new FormData();
          fd.append("type", "snapshot");
          fd.append("file", b, "snap.jpg");
          fetch(`/api/attempts/${attemptId}/events`, { method: "POST", body: fd }).catch(() => {});
        },
        "image/jpeg",
        0.6
      );
    };
    const timers = times.map((ms) => setTimeout(snap, ms));
    return () => timers.forEach(clearTimeout);
  }, [started, inProgress, settings.camera, camState, attemptId, data?.deadline_at]);

  useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), []);

  const begin = async () => {
    if (settings.camera) {
      const ok = await startCamera();
      if (!ok) {
        toast.error("Caméra requise", "Autorisez l'accès à la caméra pour passer ce test.");
        return;
      }
    }
    if (settings.require_fullscreen) {
      try {
        await document.documentElement.requestFullscreen();
      } catch {
        toast.error("Plein écran requis", "Votre navigateur a refusé le plein écran.");
        return;
      }
    }
    report(Object.keys(answers).length ? "resume" : "start");
    setStarted(true);
  };

  /* ───────── Rendu ───────── */
  const questions = data?.questions || [];
  const isAnswered = (q: AttemptQuestion) => {
    if (q.type === "file") return Boolean(files[q.id]);
    const v = answers[q.id];
    return !(v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length));
  };
  const answeredCount = questions.filter(isAnswered).length;
  const perPage = settings.one_question_per_page || settings.lock_navigation;
  const visibleQs = perPage ? questions.slice(page, page + 1) : questions;
  const unansweredRequired = questions.filter((q) => q.required && !isAnswered(q));

  const goto = (p: number) => {
    if (settings.lock_navigation && p < maxPage) return;
    setPage(p);
    setMaxPage((m) => Math.max(m, p));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const navDisabled = (i: number) => Boolean(settings.lock_navigation && (i < maxPage || i > maxPage));
  const jump = (i: number) => {
    if (perPage) goto(i);
    else document.getElementById(`q-${questions[i].id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  /** Sortie du test : remplace l'historique pour ne pas revenir sur la copie par « Précédent ». */
  const leave = (href: string) => {
    navStart();
    router.replace(href);
  };

  const fmtRemaining = useMemo(() => {
    if (remaining === null) return null;
    const s = Math.floor(remaining / 1000);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return `${h ? `${h}:` : ""}${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  }, [remaining]);

  if (error)
    return (
      <Centered>
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <p className="mt-4 font-medium">{error}</p>
        <Link href="/student/exams" className="mt-4 inline-block text-sm text-accent hover:underline">
          ← Retour à mes tests
        </Link>
      </Centered>
    );
  if (!data)
    return (
      <Centered>
        <Spinner size="lg" className="mx-auto" />
        <p className="mt-3 text-sm text-muted">Chargement du test…</p>
      </Centered>
    );

  const backHref = `/student/exams/${data.exam_id}`;

  /* ── Résultat ── */
  if (!inProgress) {
    const pct = data.score != null && data.max_score ? (data.score / data.max_score) * 100 : null;
    return (
      <div className="min-h-screen bg-bg">
        <TopBar title={data.title} />
        <main className="mx-auto max-w-3xl px-4 py-10">
          <section className="card p-8 text-center">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-success-100 text-success-600 dark:bg-success-500/15 dark:text-success-400">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h1 className="mt-4 text-xl font-semibold">Copie déposée</h1>
            <p className="mt-1 text-sm text-muted">
              {data.submitted_at ? `Le ${fmtDateTime(data.submitted_at)}` : "Votre copie a bien été enregistrée."}
            </p>
            {data.submit_reason === "timeout" && <p className="mt-2 text-sm text-amber-600 dark:text-amber-400">Dépôt automatique : le temps imparti était écoulé.</p>}
            {data.submit_reason === "violations" && <p className="mt-2 text-sm text-red-600 dark:text-red-400">Dépôt automatique : trop d&apos;infractions aux règles du test.</p>}

            {data.results_visible && data.score !== null ? (
              <div className="mx-auto mt-8 max-w-xs">
                <div className="text-5xl font-semibold tabular">
                  {fmtScore(data.score)}
                  <span className="text-xl font-normal text-muted"> / {fmtScore(data.max_score)}</span>
                </div>
                {pct != null && (
                  <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-hover">
                    <div className={cn("h-full rounded-full", pct >= 50 ? "bg-success-500" : "bg-red-500")} style={{ width: `${Math.min(100, pct)}%` }} />
                  </div>
                )}
                {data.status === "pending_review" && <p className="mt-3 text-xs text-amber-600 dark:text-amber-400">Note provisoire : des questions ouvertes restent à corriger.</p>}
              </div>
            ) : (
              <p className="mx-auto mt-6 max-w-sm rounded-xl bg-subtle px-4 py-3 text-sm text-muted">
                {data.status === "pending_review"
                  ? "Votre copie contient des questions corrigées par l'enseignant. La note sera publiée après correction."
                  : "Votre note sera communiquée ultérieurement."}
              </p>
            )}

            <div className="mt-8 flex flex-wrap justify-center gap-2">
              <Button variant="outline" onClick={() => leave("/student/exams")} icon={<ArrowLeft className="h-4 w-4" />}>
                Mes tests
              </Button>
              <Button variant="primary" onClick={() => leave(backHref)}>
                Détails du test
              </Button>
            </div>
          </section>

          {data.results_visible && (
            <section className="mt-6">
              <h2 className="mb-3 text-sm font-semibold text-muted">Correction</h2>
              <div className="card divide-y divide-line overflow-hidden">
                {questions.map((q, i) => (
                  <div key={q.id} className="p-5">
                    <div className="mb-3 flex items-start gap-3">
                      <span className="mt-0.5 grid h-6 min-w-6 shrink-0 place-items-center rounded-md bg-hover px-1 text-xs font-semibold text-muted tabular">{i + 1}</span>
                      <p className="flex-1 whitespace-pre-wrap font-medium">{q.prompt}</p>
                      <span className="shrink-0 text-sm tabular">
                        <b>{q.points_awarded != null ? fmtScore(q.points_awarded) : "…"}</b>
                        <span className="text-muted"> / {fmtScore(q.points)}</span>
                      </span>
                    </div>
                    <div className="pl-9">
                      <AnswerView q={q} />
                      {q.feedback && <p className="mt-3 rounded-lg bg-accent-soft px-3 py-2 text-sm text-accent">{q.feedback}</p>}
                      {q.explanation && <p className="mt-2 text-sm text-muted">{q.explanation}</p>}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </main>
      </div>
    );
  }

  /* ── Écran d'accueil ── */
  if (!started) {
    const active = RULES.filter((r) => settings[r.key]);
    const totalMin = data.deadline_at ? Math.round((new Date(data.deadline_at).getTime() - new Date(data.started_at).getTime()) / 60000) : null;
    return (
      <div className="min-h-screen bg-bg">
        <TopBar title={data.title} back={backHref} />
        <main className="mx-auto max-w-2xl px-4 py-10">
          <p className="text-sm text-muted">Bonjour {studentName.split(" ").slice(-1)[0] || studentName},</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{data.title}</h1>

          <dl className="mt-6 grid grid-cols-3 divide-x divide-line rounded-2xl border border-line bg-surface">
            <Stat label="Questions" value={String(questions.length)} />
            <Stat label="Points" value={fmtScore(data.max_score)} />
            <Stat label={answeredCount ? "Temps restant" : "Durée"} value={fmtRemaining ?? (totalMin ? `${totalMin} min` : "Libre")} />
          </dl>

          {answeredCount > 0 && (
            <p className="mt-4 flex items-center gap-2 rounded-xl bg-accent-soft px-4 py-2.5 text-sm text-accent">
              <RotateCcw className="h-4 w-4" /> Reprise : {answeredCount} réponse(s) déjà enregistrée(s).
            </p>
          )}

          {data.instructions && (
            <section className="mt-8">
              <h2 className="text-sm font-semibold">Consignes</h2>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-muted">{data.instructions}</p>
            </section>
          )}

          {active.length > 0 && (
            <section className="mt-8">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <ShieldCheck className="h-4 w-4 text-accent" /> Règles du test
              </h2>
              <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
                {active.map((r) => (
                  <li key={r.key} className="flex items-center gap-2 text-sm text-muted">
                    <Check className="h-4 w-4 shrink-0 text-success-600 dark:text-success-400" /> {r.label}
                  </li>
                ))}
              </ul>
              {!!settings.max_violations && (
                <p className="mt-3 text-xs text-amber-600 dark:text-amber-400">
                  Au-delà de {settings.max_violations} infraction(s), la copie est déposée automatiquement.
                </p>
              )}
            </section>
          )}

          {data.attachments.length > 0 && (
            <section className="mt-8">
              <h2 className="text-sm font-semibold">Documents</h2>
              <div className="mt-3">
                <AttachmentList items={data.attachments} />
              </div>
            </section>
          )}

          <Button
            variant="primary"
            size="lg"
            className="mt-10 w-full"
            onClick={begin}
            icon={settings.require_fullscreen ? <Maximize className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          >
            {answeredCount ? "Reprendre le test" : "Commencer le test"}
          </Button>
          <p className="mt-3 text-center text-xs text-faint">Vos réponses sont enregistrées automatiquement au fil de l&apos;eau.</p>
        </main>
      </div>
    );
  }

  /* ── Test en cours ── */
  const lowTime = remaining !== null && remaining < 5 * 60000;
  const progress = questions.length ? (answeredCount / questions.length) * 100 : 0;
  const totalMs = data.deadline_at ? Math.max(1, new Date(data.deadline_at).getTime() - new Date(data.started_at).getTime()) : 0;

  return (
    <div className={cn("min-h-screen bg-bg", settings.block_copy && "no-select")}>
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
          <LogoMark size={26} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{data.title}</div>
            <div className="flex items-center gap-1.5 text-xs text-muted">
              {saveState === "saving" ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin" /> Enregistrement…
                </>
              ) : saveState === "error" || !online ? (
                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                  <CloudOff className="h-3 w-3" /> Hors ligne · réponses gardées sur l’appareil
                </span>
              ) : saveState === "saved" ? (
                <span className="inline-flex items-center gap-1 text-success-600 dark:text-success-400">
                  <Check className="h-3 w-3" /> Copie de secours envoyée
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <Check className="h-3 w-3" /> Enregistré sur l’appareil
                </span>
              )}
            </div>
          </div>

          {violations > 0 && (
            <span className="hidden items-center gap-1 rounded-lg bg-red-50 px-2 py-1 text-xs font-medium text-red-600 sm:inline-flex dark:bg-red-500/10 dark:text-red-400">
              <AlertTriangle className="h-3.5 w-3.5" /> {violations}
              {settings.max_violations ? `/${settings.max_violations}` : ""}
            </span>
          )}
          {fmtRemaining && (
            <div
              className={cn(
                "flex h-9 items-center gap-1.5 rounded-lg px-3 font-mono text-[15px] font-semibold tabular",
                lowTime ? "bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400" : "bg-subtle text-fg"
              )}
            >
              <Clock className="h-4 w-4" /> {fmtRemaining}
            </div>
          )}
          <Button variant="success" size="sm" icon={<Send className="h-4 w-4" />} onClick={() => setConfirmOpen(true)}>
            <span className="hidden sm:inline">Déposer</span>
          </Button>
        </div>
        {/* Barre : temps restant (ou progression si pas de minuterie) */}
        <div className="h-0.5 bg-hover">
          <div
            className={cn("h-full transition-all", lowTime ? "bg-red-500" : "bg-brand-500")}
            style={{ width: `${remaining !== null && totalMs ? (remaining / totalMs) * 100 : progress}%` }}
          />
        </div>
      </header>

      {/* Connexion perdue : rien n'est perdu, tout est gardé sur l'appareil */}
      {(!online || saveState === "error") && !queuedSubmit && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <div className="mx-auto flex max-w-6xl items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>
              <b>Connexion perdue.</b> Continuez normalement : vos réponses sont gardées sur cet appareil et partiront automatiquement dès le retour du réseau.
              Ne fermez pas cette page.
            </span>
            <button onClick={() => backup()} className="ml-auto shrink-0 font-medium underline-offset-2 hover:underline">
              Réessayer
            </button>
          </div>
        </div>
      )}

      {/* Navigation mobile */}
      <div className="no-scrollbar sticky top-[58px] z-20 flex gap-1.5 overflow-x-auto border-b border-line bg-bg px-4 py-2 lg:hidden">
        {questions.map((q, i) => (
          <QChip key={q.id} n={i + 1} answered={isAnswered(q)} current={perPage ? i === page : false} disabled={navDisabled(i)} onClick={() => jump(i)} />
        ))}
      </div>

      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 lg:grid-cols-[232px_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <div className="sticky top-24 space-y-6">
            <div>
              <div className="flex items-baseline justify-between">
                <p className="text-xs font-medium text-muted">Progression</p>
                <p className="text-xs tabular text-muted">
                  <b className="text-fg">{answeredCount}</b> / {questions.length}
                </p>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-hover">
                <div className="h-full rounded-full bg-success-500 transition-all" style={{ width: `${progress}%` }} />
              </div>
              <div className="mt-4 grid grid-cols-5 gap-1.5">
                {questions.map((q, i) => (
                  <QChip key={q.id} n={i + 1} answered={isAnswered(q)} current={perPage ? i === page : false} disabled={navDisabled(i)} onClick={() => jump(i)} />
                ))}
              </div>
              <div className="mt-3 flex gap-3 text-[11px] text-faint">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-sm bg-brand-500" /> Répondue
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-sm border border-line-strong" /> À faire
                </span>
              </div>
            </div>

            {settings.camera && (
              <div>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted">
                  <span className={cn("h-1.5 w-1.5 rounded-full", camState === "on" ? "animate-pulse bg-red-500" : "bg-slate-400")} />
                  Caméra {camState === "on" ? "active" : "inactive"}
                </p>
                <div className="aspect-[4/3] overflow-hidden rounded-xl bg-navy-950">
                  {camState === "on" ? (
                    <video ref={videoRef} autoPlay muted playsInline className="h-full w-full -scale-x-100 object-cover" />
                  ) : (
                    <div className="grid h-full place-items-center text-red-400">
                      <CameraOff className="h-6 w-6" />
                    </div>
                  )}
                </div>
              </div>
            )}

            {data.attachments.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-medium text-muted">Documents</p>
                <AttachmentList items={data.attachments} compact />
              </div>
            )}
          </div>
        </aside>

        <main className="min-w-0 space-y-5">
          {visibleQs.map((q) => {
            const i = questions.indexOf(q);
            return (
              <section key={q.id} id={`q-${q.id}`} className="card scroll-mt-28 p-4 sm:p-7">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-xs font-medium text-muted">
                    Question {i + 1} <span className="text-faint">/ {questions.length}</span>
                    {q.required && <span className="ml-1 text-red-500">*</span>}
                  </span>
                  <span className="text-xs text-muted tabular">
                    {fmtScore(q.points)} pt{q.points > 1 ? "s" : ""}
                  </span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-[17px] font-medium leading-relaxed">{q.prompt}</p>
                <QuestionAttachment q={q} />
                <div className="mt-5">
                  <AnswerInput q={q} value={answers[q.id]} fileName={files[q.id]} onChange={(v) => setAnswer(q.id, v)} attemptId={attemptId} onFile={(n) => setFiles((f) => ({ ...f, [q.id]: n }))} />
                </div>
              </section>
            );
          })}

          {perPage ? (
            <div className="flex items-center justify-between gap-3">
              <Button variant="ghost" disabled={page === 0 || settings.lock_navigation} onClick={() => goto(page - 1)} icon={<ArrowLeft className="h-4 w-4" />}>
                Précédente
              </Button>
              {page < questions.length - 1 ? (
                <Button variant="primary" onClick={() => goto(page + 1)}>
                  Suivante <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button variant="success" onClick={() => setConfirmOpen(true)} icon={<Send className="h-4 w-4" />}>
                  Terminer et déposer
                </Button>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 py-6">
              <Button variant="success" size="lg" onClick={() => setConfirmOpen(true)} icon={<Send className="h-4 w-4" />}>
                Terminer et déposer
              </Button>
              <p className="text-xs text-faint">
                {answeredCount} / {questions.length} question(s) répondue(s)
              </p>
            </div>
          )}
        </main>
      </div>

      {queuedSubmit && (
        <div className="fixed inset-0 z-[150] grid place-items-center bg-bg/95 p-6 text-center">
          <div className="max-w-sm">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
              <CloudOff className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-lg font-semibold">Dépôt en attente de connexion</h2>
            <p className="mt-2 text-sm text-muted">
              Votre copie est prête et gardée sur cet appareil. Elle sera déposée automatiquement dès que la connexion reviendra.
              <b className="text-fg"> Ne fermez pas cette page.</b>
            </p>
            <Button variant="primary" className="mt-6" loading={submitting} onClick={() => submit(queuedSubmit)}>
              Réessayer maintenant
            </Button>
          </div>
        </div>
      )}

      {fsLost && settings.require_fullscreen && (
        <div className="fixed inset-0 z-[200] grid place-items-center bg-navy-950/95 p-6 text-center text-white">
          <div>
            <Maximize className="mx-auto h-10 w-10" />
            <p className="mt-4 text-xl font-semibold">Plein écran requis</p>
            <p className="mt-1 text-sm text-white/70">La sortie du plein écran a été enregistrée. Revenez en plein écran pour continuer.</p>
            <Button variant="accent" className="mt-6" onClick={() => document.documentElement.requestFullscreen().catch(() => {})}>
              Revenir en plein écran
            </Button>
          </div>
        </div>
      )}

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Déposer votre copie ?"
        footer={
          <>
            <Button onClick={() => setConfirmOpen(false)}>Continuer</Button>
            <Button variant="success" loading={submitting} onClick={() => submit("submit")} icon={<Send className="h-4 w-4" />}>
              Déposer définitivement
            </Button>
          </>
        }
      >
        <div className="flex items-center gap-4">
          <div className="text-3xl font-semibold tabular">
            {answeredCount}
            <span className="text-base font-normal text-muted"> / {questions.length}</span>
          </div>
          <p className="text-sm text-muted">question(s) répondue(s). Après le dépôt, vous ne pourrez plus modifier vos réponses.</p>
        </div>
        {unansweredRequired.length > 0 && (
          <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
            Obligatoire(s) sans réponse : {unansweredRequired.map((q) => questions.indexOf(q) + 1).join(", ")}
          </p>
        )}
      </Modal>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-4 py-3 text-center">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular">{value}</dd>
    </div>
  );
}

function QChip({ n, answered, current, disabled, onClick }: { n: number; answered: boolean; current: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "h-8 min-w-8 shrink-0 rounded-lg px-1.5 text-xs font-semibold tabular transition disabled:cursor-not-allowed disabled:opacity-35",
        answered ? "bg-brand-500 text-white hover:bg-brand-600" : "border border-line-strong text-muted hover:border-brand-400 hover:text-fg",
        current && "ring-2 ring-brand-500 ring-offset-2 ring-offset-bg"
      )}
    >
      {n}
    </button>
  );
}

function AnswerInput({
  q,
  value,
  fileName,
  onChange,
  attemptId,
  onFile,
}: {
  q: AttemptQuestion;
  value: unknown;
  fileName?: string;
  onChange: (v: unknown) => void;
  attemptId: string;
  onFile: (name: string) => void;
}) {
  const toast = useToast();
  const [uploading, setUploading] = useState(false);
  if (q.type === "single" || q.type === "true_false" || q.type === "multiple") {
    const multi = q.type === "multiple";
    const sel = multi ? new Set((value as string[]) || []) : new Set(value ? [String(value)] : []);
    return (
      <div className={cn("grid gap-2", q.type === "true_false" && "sm:grid-cols-2")}>
        {multi && <p className="mb-1 text-xs text-muted">Plusieurs réponses possibles</p>}
        {q.options.map((o, i) => {
          const on = sel.has(o.id);
          return (
            <button
              key={o.id}
              onClick={() => {
                if (multi) {
                  const n = new Set(sel);
                  n.has(o.id) ? n.delete(o.id) : n.add(o.id);
                  onChange([...n]);
                } else onChange(on ? null : o.id);
              }}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl border px-4 py-3.5 text-left text-[15px] transition",
                on ? "border-brand-500 bg-accent-soft ring-1 ring-brand-500" : "border-line hover:border-brand-300 hover:bg-subtle"
              )}
            >
              <span
                className={cn(
                  "grid h-7 w-7 shrink-0 place-items-center border text-xs font-semibold transition",
                  multi ? "rounded-md" : "rounded-lg",
                  on ? "border-brand-600 bg-brand-600 text-white" : "border-line-strong bg-surface text-muted"
                )}
              >
                {on ? <Check className="h-4 w-4" /> : q.type === "true_false" ? (i === 0 ? "V" : "F") : String.fromCharCode(65 + i)}
              </span>
              {o.label}
            </button>
          );
        })}
      </div>
    );
  }
  if (q.type === "long_text") {
    const text = (value as string) || "";
    return (
      <div>
        <textarea
          value={text}
          onChange={(e) => onChange(e.target.value)}
          rows={8}
          placeholder="Rédigez votre réponse…"
          className="w-full rounded-xl border border-line bg-surface px-4 py-3 text-[15px] leading-relaxed outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10"
        />
        <p className="mt-1 text-right text-xs text-faint">{text.trim() ? text.trim().split(/\s+/).length : 0} mot(s)</p>
      </div>
    );
  }
  if (q.type === "file") {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <label className={cn("inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line-strong px-5 py-4 text-sm hover:border-brand-400 hover:bg-subtle", uploading && "opacity-60")}>
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
          {fileName ? "Remplacer le fichier" : "Déposer un fichier"}
          <input
            type="file"
            hidden
            disabled={uploading}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setUploading(true);
              const fd = new FormData();
              fd.append("question_id", q.id);
              fd.append("file", f);
              try {
                const r = await api<{ file_name: string }>(`/api/attempts/${attemptId}/upload`, { form: fd });
                onFile(r.file_name);
                toast.success("Fichier déposé", `${f.name} (${fileSize(f.size)})`);
              } catch (err) {
                toast.error((err as Error).message);
              } finally {
                setUploading(false);
                e.target.value = "";
              }
            }}
          />
        </label>
        {fileName && (
          <FileChip name={fileName} className="w-fit max-w-full sm:min-w-[220px]" trailing={<Check className="h-4 w-4 shrink-0 text-success-600" />} />
        )}
      </div>
    );
  }
  return (
    <input
      value={(value as string) ?? ""}
      onChange={(e) => onChange(e.target.value)}
      inputMode={q.type === "number" ? "decimal" : "text"}
      placeholder={q.type === "number" ? "Votre réponse (nombre)" : "Votre réponse"}
      className="h-12 w-full max-w-md rounded-xl border border-line bg-surface px-4 text-[15px] outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10"
    />
  );
}

function AttachmentList({ items, compact }: { items: AttemptPayload["attachments"]; compact?: boolean }) {
  return (
    <ul className="space-y-1.5">
      {items.map((d) => (
        <li key={d.id}>
          <FileChip
            name={d.file_name}
            mime={d.mime_type}
            title={d.title}
            sizeBytes={d.size_bytes}
            href={`/api/documents/${d.id}/download?inline=1`}
            compact={compact}
            trailing={<Download className="h-3.5 w-3.5 shrink-0 text-faint" />}
          />
        </li>
      ))}
    </ul>
  );
}

function TopBar({ title, back }: { title: string; back?: string }) {
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
        {back ? (
          <Link href={back} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-hover hover:text-fg" title="Retour">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        ) : (
          <LogoMark size={26} />
        )}
        <span className="truncate text-sm font-semibold">{title}</span>
        <ThemeToggle className="ml-auto" />
      </div>
    </header>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="grid min-h-screen place-items-center p-6 text-center">{<div>{children}</div>}</div>;
}

