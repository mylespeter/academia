/**
 * Moteur de l'invite de commandes Windows simulée (cmd.exe, Windows 10, français).
 * Aucune commande ne touche au vrai système : tout se passe dans un système de fichiers virtuel.
 *
 * Pris en charge : variables %VAR%, enchaînements & && ||, tubes |, redirections > >> 2> <,
 * scripts .bat/.cmd (echo off, @, rem, ::, goto, call, %1…%9, pause, exit /b, if, for),
 * historique, complétion par Tab, Ctrl+C.
 */
import {
  BASE_FREE,
  DISK_SIZE,
  INVALID_NAME,
  SERIAL,
  clone,
  defaultFs,
  getNode,
  hasWildcard,
  parsePath,
  realSegs,
  showPath,
  size,
  wildcard,
  type DirNode,
  type FileNode,
  type Node,
} from "./vfs";

export interface CmdIO {
  write(text: string): void;
  clear(): void;
  /** Lecture d'une ligne (null si Ctrl+C). */
  readLine(): Promise<string | null>;
  /** Attente d'une touche (renvoie la touche, "^C" si Ctrl+C). */
  readKey(): Promise<string>;
  setTitle(title: string): void;
  setColor(code: string | null): void;
  exit(): void;
  openEditor(opts: { title: string; content: string; save: (text: string) => void }): void;
  notify(message: string): void;
  cancelled(): boolean;
  resetCancel(): void;
}

export interface CmdState {
  v: 1;
  fs: DirNode;
  cwd: string[];
  env: Record<string, string>;
  history: string[];
  color: string | null;
  prompt: string;
  title: string | null;
}

const HOST = "DESKTOP-ACAD01";
const VERSION = "10.0.19045.4651";
export const BANNER = `Microsoft Windows [version ${VERSION}]\n(c) Microsoft Corporation. Tous droits réservés.\n`;

const MSG = {
  notRecognized: (c: string) => `'${c}' n’est pas reconnu en tant que commande interne\nou externe, un programme exécutable ou un fichier de commandes.`,
  pathNotFound: "Le chemin d’accès spécifié est introuvable.",
  fileNotFound: "Le fichier spécifié est introuvable.",
  driveNotFound: "Le lecteur spécifié est introuvable.",
  syntax: "La syntaxe de la commande n’est pas correcte.",
  badName: "La syntaxe du nom de fichier, de répertoire ou de volume est incorrecte.",
  accessDenied: "Accès refusé.",
  notEmpty: "Le répertoire n’est pas vide.",
  invalidDir: "Nom de répertoire non valide.",
  privilege: "Le client ne dispose pas d’un privilège nécessaire.",
};

type Out = { write: (s: string) => void };
type Ctx = {
  io: CmdIO;
  out: Out;
  stdin: string | null;
  batch: BatchCtx | null;
};
type BatchCtx = { args: string[]; lines: string[]; pc: number; exit: boolean; exitCode: number | null };

const HELP: [string, string][] = [
  ["ATTRIB", "Affiche ou modifie les attributs d’un fichier."],
  ["CALL", "Appelle un fichier de commandes à partir d’un autre."],
  ["CD", "Modifie le répertoire ou affiche le répertoire actif."],
  ["CHDIR", "Modifie le répertoire ou affiche le répertoire actif."],
  ["CLS", "Efface l’écran."],
  ["CMD", "Exécute une nouvelle instance de l’interpréteur de commandes de Windows."],
  ["COLOR", "Modifie les couleurs du premier plan et de l’arrière-plan de la console."],
  ["COPY", "Copie un ou plusieurs fichiers."],
  ["DATE", "Affiche ou définit la date."],
  ["DEL", "Supprime un ou plusieurs fichiers."],
  ["DIR", "Affiche la liste des fichiers et des sous-répertoires d’un répertoire."],
  ["ECHO", "Affiche des messages ou active/désactive l’affichage des commandes."],
  ["ERASE", "Supprime un ou plusieurs fichiers."],
  ["EXIT", "Quitte l’interpréteur de commandes (CMD.EXE)."],
  ["FC", "Compare deux fichiers et affiche les différences."],
  ["FIND", "Recherche une chaîne de caractères dans un ou plusieurs fichiers."],
  ["FINDSTR", "Cherche des chaînes dans les fichiers."],
  ["FOR", "Exécute une commande sur chaque fichier d’un ensemble de fichiers."],
  ["GOTO", "Indique l’exécution d’un fichier de commandes pour une ligne identifiée par une étiquette."],
  ["HELP", "Affiche des informations sur les commandes de Windows."],
  ["HOSTNAME", "Affiche le nom de l’ordinateur."],
  ["IF", "Effectue un traitement conditionnel dans un fichier de commandes."],
  ["IPCONFIG", "Affiche la configuration IP de Windows."],
  ["MD", "Crée un répertoire."],
  ["MKDIR", "Crée un répertoire."],
  ["MORE", "Affiche la sortie écran par écran."],
  ["MOVE", "Déplace un ou plusieurs fichiers d’un répertoire à un autre."],
  ["NETSTAT", "Affiche les statistiques de protocole et les connexions réseau."],
  ["NOTEPAD", "Ouvre le Bloc-notes."],
  ["NSLOOKUP", "Interroge un serveur DNS."],
  ["PATH", "Affiche ou définit le chemin de recherche des fichiers exécutables."],
  ["PAUSE", "Interrompt l’exécution d’un fichier de commandes et affiche un message."],
  ["PING", "Teste la connexion avec un autre ordinateur."],
  ["PROMPT", "Modifie l’invite de commande de Windows."],
  ["RD", "Supprime un répertoire."],
  ["REM", "Insère un commentaire dans un fichier de commandes."],
  ["REN", "Renomme un ou plusieurs fichiers."],
  ["RENAME", "Renomme un ou plusieurs fichiers."],
  ["RMDIR", "Supprime un répertoire."],
  ["SET", "Affiche, définit ou supprime des variables d’environnement Windows."],
  ["SHUTDOWN", "Permet un arrêt local ou distant de l’ordinateur."],
  ["SORT", "Trie les entrées."],
  ["SYSTEMINFO", "Affiche les propriétés et la configuration de l’ordinateur."],
  ["TASKKILL", "Termine un processus ou une application en cours d’exécution."],
  ["TASKLIST", "Affiche toutes les tâches en cours d’exécution."],
  ["TIME", "Affiche ou définit l’heure du système."],
  ["TIMEOUT", "Attend un nombre de secondes donné."],
  ["TITLE", "Définit le titre de la fenêtre pour une session CMD.EXE."],
  ["TRACERT", "Détermine l’itinéraire vers une destination."],
  ["TREE", "Affiche de façon graphique la structure de répertoire d’un lecteur ou d’un chemin d’accès."],
  ["TYPE", "Affiche le contenu d’un fichier texte."],
  ["VER", "Affiche la version de Windows."],
  ["VOL", "Affiche le nom de volume et le numéro de série d’un disque."],
  ["WHERE", "Affiche l’emplacement des fichiers correspondant à un modèle de recherche."],
  ["WHOAMI", "Affiche l’utilisateur connecté."],
];

const USAGE: Record<string, string> = {
  dir: "Affiche la liste des fichiers et des sous-répertoires d’un répertoire.\n\nDIR [lecteur:][chemin][nomfichier] [/A] [/B] [/S] [/W]\n\n  /A   Affiche les fichiers cachés.\n  /B   Utilise le format abrégé (noms seuls).\n  /S   Affiche les fichiers d’un répertoire et de tous ses sous-répertoires.\n  /W   Utilise le format large.",
  cd: "Affiche le nom du répertoire actif ou change de répertoire.\n\nCHDIR [/D] [lecteur:][chemin]\nCHDIR [..]\nCD [/D] [lecteur:][chemin]\nCD [..]\n\n  ..   Indique que vous voulez aller au répertoire parent.",
  md: "Crée un répertoire.\n\nMKDIR [lecteur:]chemin\nMD [lecteur:]chemin\n\nMKDIR crée les répertoires intermédiaires si nécessaire.",
  rd: "Supprime un répertoire.\n\nRMDIR [/S] [/Q] [lecteur:]chemin\nRD [/S] [/Q] [lecteur:]chemin\n\n    /S      Supprime aussi tous les fichiers et sous-répertoires.\n    /Q      Mode silencieux, ne demande pas de confirmation.",
  del: "Supprime un ou plusieurs fichiers.\n\nDEL [/P] [/F] [/S] [/Q] [/A] noms\nERASE [/P] [/F] [/S] [/Q] [/A] noms\n\n  /Q   Mode silencieux, ne demande pas de confirmation pour les caractères génériques.",
  copy: "Copie un ou plusieurs fichiers.\n\nCOPY source [destination]\nCOPY CON fichier     (tapez le texte, terminez par Ctrl+Z puis Entrée)",
  ping: "Utilisation : ping [-t] [-n nombre] nom_cible\n\nOptions :\n    -t             Effectue un test ping sur l’hôte spécifié jusqu’à son arrêt (Ctrl+C).\n    -n nombre      Nombre de demandes d’écho à envoyer.",
  echo: "Affiche des messages ou active/désactive l’affichage des commandes.\n\n  ECHO [ON | OFF]\n  ECHO [message]\n\nTapez ECHO sans paramètre pour afficher le paramètre d’écho en cours.",
  set: "Affiche, définit ou supprime des variables d’environnement cmd.exe.\n\nSET [variable=[chaîne]]\nSET /A expression\nSET /P variable=[texteInvite]",
  color: "Modifie les couleurs par défaut du premier plan et de l’arrière-plan de la console.\n\nCOLOR [attr]\n\n  attr  Spécifie les attributs de couleur (deux chiffres hexadécimaux :\n        le premier pour l’arrière-plan, le second pour le premier plan).\n\n    0 = Noir       8 = Gris\n    1 = Bleu       9 = Bleu clair\n    2 = Vert       A = Vert clair\n    3 = Bleu-gris  B = Cyan\n    4 = Rouge      C = Rouge clair\n    5 = Violet     D = Violet clair\n    6 = Jaune      E = Jaune clair\n    7 = Blanc      F = Blanc brillant\n\nExemple : « COLOR 0A » affiche du vert clair sur fond noir.",
  tree: "Représente graphiquement la structure de répertoires d’un lecteur ou d’un chemin.\n\nTREE [lecteur:][chemin] [/F] [/A]\n\n   /F   Affiche les noms des fichiers de chaque répertoire.\n   /A   Utilise des caractères ASCII au lieu des caractères étendus.",
};

/* Réseau simulé */
const KNOWN_HOSTS: Record<string, string> = {
  "google.com": "142.250.179.110",
  "www.google.com": "142.250.179.100",
  "youtube.com": "142.250.201.14",
  "facebook.com": "157.240.202.35",
  "microsoft.com": "20.70.246.20",
  "www.microsoft.com": "23.45.229.141",
  "wikipedia.org": "185.15.58.224",
  "github.com": "140.82.121.4",
  "amazon.com": "54.239.28.85",
  "cloudflare.com": "104.16.132.229",
  "one.one.one.one": "1.1.1.1",
  "dns.google": "8.8.8.8",
};
const LOCAL_IP = "192.168.1.24";
const GATEWAY = "192.168.1.1";

function hashCode(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function resolveHost(name: string): string | null {
  const n = name.toLowerCase().replace(/\.$/, "");
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(n)) return n.split(".").every((x) => Number(x) <= 255) ? n : null;
  if (n === "localhost") return "127.0.0.1";
  if (n === HOST.toLowerCase()) return LOCAL_IP;
  if (KNOWN_HOSTS[n]) return KNOWN_HOSTS[n];
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(n)) return null;
  const h = hashCode(n);
  return `${(h % 200) + 20}.${(h >> 8) % 255}.${(h >> 16) % 255}.${((h >> 24) % 250) + 2}`;
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const fmtDate = (t: number) => {
  const d = new Date(t);
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
};
const fmtTime = (t: number) => {
  const d = new Date(t);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};
const fmtNum = (n: number) => n.toLocaleString("fr-FR").replace(/\s/g, " ");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Découpe en arguments en respectant les guillemets (les guillemets sont retirés). */
function tokenize(s: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  let has = false;
  for (const ch of s) {
    if (ch === '"') {
      q = !q;
      has = true;
      continue;
    }
    if (!q && /\s/.test(ch)) {
      if (cur || has) out.push(cur);
      cur = "";
      has = false;
      continue;
    }
    cur += ch;
  }
  if (cur || has) out.push(cur);
  return out;
}

/** Sépare options (/x) et arguments. */
function splitArgs(rest: string) {
  const tokens = tokenize(rest);
  const flags = new Set<string>();
  const args: string[] = [];
  for (const t of tokens) {
    if (/^\/./.test(t) && !t.includes("\\")) {
      // « /a/b » = plusieurs options collées
      for (const f of t.split("/").filter(Boolean)) flags.add(f.toLowerCase());
    } else args.push(t);
  }
  return { flags, args, tokens };
}

/** Évaluateur d'expressions entières pour SET /A. */
function evalArith(expr: string, getVar: (n: string) => number, setVar: (n: string, v: number) => void): number {
  const src = expr.replace(/"/g, "");
  let i = 0;
  const peek = () => src.slice(i).match(/^\s*(\d+|0x[0-9a-f]+|[A-Za-z_][\w]*|<<|>>|[-+*/%()&|^~!=,])/i)?.[1] ?? null;
  const next = () => {
    const m = src.slice(i).match(/^\s*(\d+|0x[0-9a-f]+|[A-Za-z_][\w]*|<<|>>|[-+*/%()&|^~!=,])/i);
    if (!m) throw new Error("syntax");
    i += m[0].length;
    return m[1];
  };
  const primary = (): number => {
    const t = next();
    if (t === "(") {
      const v = assign();
      if (next() !== ")") throw new Error("paren");
      return v;
    }
    if (t === "-") return -primary();
    if (t === "+") return primary();
    if (t === "!") return primary() ? 0 : 1;
    if (t === "~") return ~primary();
    if (/^0x/i.test(t)) return parseInt(t, 16);
    if (/^\d/.test(t)) return /^0\d/.test(t) ? parseInt(t, 8) : parseInt(t, 10);
    return getVar(t);
  };
  const mul = (): number => {
    let v = primary();
    for (let p = peek(); p === "*" || p === "/" || p === "%"; p = peek()) {
      next();
      const r = primary();
      if ((p === "/" || p === "%") && r === 0) throw new Error("div0");
      v = p === "*" ? Math.imul(v, r) : p === "/" ? Math.trunc(v / r) : v % r;
    }
    return v;
  };
  const add = (): number => {
    let v = mul();
    for (let p = peek(); p === "+" || p === "-"; p = peek()) {
      next();
      v = p === "+" ? (v + mul()) | 0 : (v - mul()) | 0;
    }
    return v;
  };
  const shift = (): number => {
    let v = add();
    for (let p = peek(); p === "<<" || p === ">>"; p = peek()) {
      next();
      v = p === "<<" ? v << add() : v >> add();
    }
    return v;
  };
  const bit = (): number => {
    let v = shift();
    for (let p = peek(); p === "&" || p === "|" || p === "^"; p = peek()) {
      next();
      const r = shift();
      v = p === "&" ? v & r : p === "|" ? v | r : v ^ r;
    }
    return v;
  };
  const assign = (): number => {
    const save = i;
    const m = src.slice(i).match(/^\s*([A-Za-z_]\w*)\s*([-+*/%]?)=(?!=)/);
    if (m) {
      i += m[0].length;
      const val = assign();
      const cur = getVar(m[1]);
      const res = m[2] === "+" ? cur + val : m[2] === "-" ? cur - val : m[2] === "*" ? cur * val : m[2] === "/" ? Math.trunc(cur / val) : m[2] === "%" ? cur % val : val;
      setVar(m[1], res | 0);
      return res | 0;
    }
    i = save;
    return bit();
  };
  let last = 0;
  do {
    last = assign();
  } while (peek() === "," && next());
  if (src.slice(i).trim()) throw new Error("syntax");
  return last;
}

export class CmdEngine {
  fs: DirNode;
  cwd: string[];
  env: Record<string, string>; // clés en MAJUSCULES → [nom d'origine, valeur] encodé "Nom=valeur"
  history: string[];
  color: string | null;
  promptFmt: string;
  title: string | null;
  echoOn = true;
  errorlevel = 0;
  username: string;
  dirty = false;
  private procs = new Map<number, string>();

  constructor(username: string, state?: CmdState | null) {
    this.username = username.replace(/[^\w.-]/g, "") || "etudiant";
    const s = state && state.v === 1 && state.fs?.t === "d" ? state : null;
    this.fs = s ? s.fs : defaultFs(this.username);
    this.cwd = s && getNode(this.fs, s.cwd)?.t === "d" ? s.cwd : ["Users", this.username];
    this.history = s?.history?.slice(-200) ?? [];
    this.color = s?.color ?? null;
    this.promptFmt = s?.prompt || "$P$G";
    this.title = s?.title ?? null;
    this.env = {};
    const u = this.username;
    const defaults: [string, string][] = [
      ["ALLUSERSPROFILE", "C:\\ProgramData"],
      ["APPDATA", `C:\\Users\\${u}\\AppData\\Roaming`],
      ["CommonProgramFiles", "C:\\Program Files\\Common Files"],
      ["COMPUTERNAME", HOST],
      ["ComSpec", "C:\\Windows\\system32\\cmd.exe"],
      ["HOMEDRIVE", "C:"],
      ["HOMEPATH", `\\Users\\${u}`],
      ["LOCALAPPDATA", `C:\\Users\\${u}\\AppData\\Local`],
      ["LOGONSERVER", `\\\\${HOST}`],
      ["NUMBER_OF_PROCESSORS", "8"],
      ["OS", "Windows_NT"],
      ["Path", "C:\\Windows\\system32;C:\\Windows;C:\\Windows\\System32\\Wbem;C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\"],
      ["PATHEXT", ".COM;.EXE;.BAT;.CMD;.VBS;.VBE;.JS;.JSE;.WSF;.WSH;.MSC"],
      ["PROCESSOR_ARCHITECTURE", "AMD64"],
      ["ProgramData", "C:\\ProgramData"],
      ["ProgramFiles", "C:\\Program Files"],
      ["ProgramFiles(x86)", "C:\\Program Files (x86)"],
      ["PROMPT", "$P$G"],
      ["PUBLIC", "C:\\Users\\Public"],
      ["SystemDrive", "C:"],
      ["SystemRoot", "C:\\Windows"],
      ["TEMP", `C:\\Users\\${u}\\AppData\\Local\\Temp`],
      ["TMP", `C:\\Users\\${u}\\AppData\\Local\\Temp`],
      ["USERDOMAIN", HOST],
      ["USERNAME", u],
      ["USERPROFILE", `C:\\Users\\${u}`],
      ["windir", "C:\\Windows"],
    ];
    for (const [k, v] of defaults) this.env[k.toUpperCase()] = `${k}=${v}`;
    for (const [k, v] of Object.entries(s?.env ?? {})) this.env[k.toUpperCase()] = `${k}=${v}`;
    this.userEnv = { ...(s?.env ?? {}) };
    const base = [4, 88, 412, 768, 1120, 1488, 2204, 3312, 4012, 5124, 6232];
    ["System Idle Process", "System", "smss.exe", "csrss.exe", "wininit.exe", "services.exe", "lsass.exe", "svchost.exe", "explorer.exe", "cmd.exe", "conhost.exe"].forEach((n, i) => this.procs.set(base[i], n));
  }

  /* ─────────────── État ─────────────── */

  private userEnv: Record<string, string> = {};
  serialize(): CmdState {
    return { v: 1, fs: this.fs, cwd: this.cwd, env: this.userEnv, history: this.history.slice(-200), color: this.color, prompt: this.promptFmt, title: this.title };
  }
  reset() {
    this.fs = defaultFs(this.username);
    this.cwd = ["Users", this.username];
    this.userEnv = {};
    this.color = null;
    this.promptFmt = "$P$G";
    this.title = null;
    this.dirty = true;
  }

  getEnv(name: string): string | undefined {
    const e = this.env[name.toUpperCase()];
    return e === undefined ? undefined : e.slice(e.indexOf("=") + 1);
  }
  private setEnv(name: string, value: string | null) {
    const k = name.toUpperCase();
    if (value === null || value === "") {
      delete this.env[k];
      delete this.userEnv[name];
    } else {
      this.env[k] = `${name}=${value}`;
      this.userEnv[name] = value;
    }
    this.dirty = true;
  }

  get cwdPath() {
    return showPath(realSegs(this.fs, this.cwd));
  }

  prompt(): string {
    const now = new Date();
    return this.promptFmt.replace(/\$(.)/g, (_, c: string) => {
      switch (c.toUpperCase()) {
        case "P":
          return this.cwdPath;
        case "G":
          return ">";
        case "L":
          return "<";
        case "N":
          return "C";
        case "T":
          return `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())},${pad2(Math.floor(now.getMilliseconds() / 10))}`;
        case "D":
          return fmtDate(now.getTime());
        case "_":
          return "\n";
        case "$":
          return "$";
        case "S":
          return " ";
        case "V":
          return `Microsoft Windows [version ${VERSION}]`;
        default:
          return "";
      }
    });
  }

  /* ─────────────── Exécution ─────────────── */

  /** Exécute une ligne saisie au clavier. */
  async run(line: string, io: CmdIO) {
    const trimmed = line.trim();
    if (trimmed) {
      if (this.history[this.history.length - 1] !== line) this.history.push(line);
      if (this.history.length > 200) this.history.shift();
      this.dirty = true;
    }
    io.resetCancel();
    await this.exec(line, { io, out: io, stdin: null, batch: null });
  }

  /** Expansion des variables, de gauche à droite comme cmd.exe (%%, %1…%9, %*, %NOM%). */
  private expand(s: string, batch: BatchCtx | null): string {
    let out = "";
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch !== "%") {
        out += ch;
        continue;
      }
      const next = s[i + 1];
      if (batch && next === "%") {
        out += "%";
        i++;
        continue;
      }
      if (batch && next !== undefined && /[0-9*~]/.test(next)) {
        const m = /^%(~?)([0-9*])/.exec(s.slice(i));
        if (m) {
          const v = m[2] === "*" ? batch.args.slice(1).join(" ") : batch.args[Number(m[2])] ?? "";
          out += m[1] ? v.replace(/^"(.*)"$/, "$1") : v;
          i += m[0].length - 1;
          continue;
        }
      }
      const close = s.indexOf("%", i + 1);
      const name = close > i + 1 ? s.slice(i + 1, close) : "";
      if (name && !/\s/.test(name)) {
        const v = this.dynamicVar(name);
        if (v !== undefined) out += v;
        else if (!batch) out += `%${name}%`;
        i = close;
        continue;
      }
      out += "%";
    }
    return out;
  }

  private dynamicVar(name: string): string | undefined {
    const n = name.toUpperCase();
    if (n === "CD") return this.cwdPath;
    if (n === "DATE") return fmtDate(Date.now());
    if (n === "TIME") {
      const d = new Date();
      return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())},${pad2(Math.floor(d.getMilliseconds() / 10))}`;
    }
    if (n === "RANDOM") return String(Math.floor(Math.random() * 32768));
    if (n === "ERRORLEVEL") return String(this.errorlevel);
    if (n === "CMDCMDLINE") return '"C:\\Windows\\system32\\cmd.exe" ';
    return this.getEnv(name);
  }

  /** Découpe selon & && || (hors guillemets et parenthèses). */
  private splitSeq(line: string) {
    const parts: { cmd: string; op: "&" | "&&" | "||" | null }[] = [];
    let cur = "";
    let q = false;
    let depth = 0;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') q = !q;
      if (!q && ch === "(") depth++;
      if (!q && ch === ")") depth = Math.max(0, depth - 1);
      if (!q && depth === 0 && ch === "^" && i + 1 < line.length) {
        cur += ch + line[++i];
        continue;
      }
      if (!q && depth === 0 && ch === "&") {
        const op = line[i + 1] === "&" ? "&&" : "&";
        if (op === "&&") i++;
        parts.push({ cmd: cur, op });
        cur = "";
        continue;
      }
      if (!q && depth === 0 && ch === "|" && line[i + 1] === "|") {
        i++;
        parts.push({ cmd: cur, op: "||" });
        cur = "";
        continue;
      }
      cur += ch;
    }
    parts.push({ cmd: cur, op: null });
    return parts;
  }

  private splitPipe(line: string) {
    const parts: string[] = [];
    let cur = "";
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') q = !q;
      if (!q && ch === "^" && i + 1 < line.length) {
        cur += ch + line[++i];
        continue;
      }
      if (!q && ch === "|") {
        parts.push(cur);
        cur = "";
        continue;
      }
      cur += ch;
    }
    parts.push(cur);
    return parts;
  }

  async exec(raw: string, ctx: Ctx): Promise<number> {
    const line = this.expand(raw, ctx.batch);
    const seq = this.splitSeq(line);
    let prevOp: "&" | "&&" | "||" | null = null;
    let code = 0;
    for (const part of seq) {
      if (ctx.io.cancelled()) break;
      if (prevOp === "&&" && code !== 0) {
        prevOp = part.op;
        continue;
      }
      if (prevOp === "||" && code === 0) {
        prevOp = part.op;
        continue;
      }
      code = await this.execPipeline(part.cmd, ctx);
      prevOp = part.op;
    }
    return code;
  }

  private async execPipeline(line: string, ctx: Ctx): Promise<number> {
    const stages = this.splitPipe(line);
    if (stages.length === 1) return this.execSimple(stages[0], ctx);
    let input: string | null = ctx.stdin;
    let code = 0;
    for (let i = 0; i < stages.length; i++) {
      const last = i === stages.length - 1;
      if (last) {
        code = await this.execSimple(stages[i], { ...ctx, stdin: input });
      } else {
        let buf = "";
        code = await this.execSimple(stages[i], { ...ctx, stdin: input, out: { write: (s) => (buf += s) } });
        input = buf;
      }
    }
    return code;
  }

  /** Commande simple avec redirections. */
  private async execSimple(raw: string, ctx: Ctx): Promise<number> {
    let line = raw;
    // Redirections (hors guillemets)
    const redirs: { fd: string; append: boolean; target: string }[] = [];
    let inputFile: string | null = null;
    line = line.replace(/(\d?)(>>|>|<)\s*(&\d|"[^"]*"|[^\s<>|&]+)/g, (_m, fd: string, op: string, target: string) => {
      if (op === "<") inputFile = target;
      else redirs.push({ fd: fd || "1", append: op === ">>", target });
      return "";
    });
    line = line.replace(/\^(.)/g, "$1");
    if (!line.trim()) return 0;

    let stdin = ctx.stdin;
    if (inputFile) {
      const f = this.readFile(inputFile);
      if (f === null) {
        ctx.out.write(MSG.fileNotFound + "\n");
        return 1;
      }
      stdin = f;
    }

    const outRedir = redirs.filter((r) => r.fd === "1").pop();
    const errRedir = redirs.filter((r) => r.fd === "2").pop();
    let buf = "";
    const out: Out = outRedir ? { write: (s) => (buf += s) } : ctx.out;
    const code = await this.dispatch(line.trim(), { ...ctx, out, stdin });
    void errRedir; // les erreurs restent affichées à l'écran sauf 2>nul (géré ci-dessous)

    if (outRedir) {
      const t = outRedir.target.replace(/^"(.*)"$/, "$1");
      if (t.toLowerCase() === "nul") return code;
      if (t === "&2") {
        ctx.out.write(buf);
        return code;
      }
      const err = this.writeFile(t, buf, outRedir.append);
      if (err) {
        ctx.out.write(err + "\n");
        return 1;
      }
    }
    return code;
  }

  private readFile(path: string): string | null {
    const r = parsePath(path, this.cwd);
    if ("error" in r) return null;
    const n = getNode(this.fs, r.segs);
    return n && n.t === "f" ? n.c : null;
  }

  /** Écrit un fichier (création si besoin). Renvoie un message d'erreur ou null. */
  writeFile(path: string, content: string, append = false): string | null {
    const r = parsePath(path, this.cwd);
    if ("error" in r) return MSG.driveNotFound;
    if (!r.segs.length) return MSG.accessDenied;
    const name = r.segs[r.segs.length - 1];
    if (INVALID_NAME.test(name)) return MSG.badName;
    const parent = getNode(this.fs, r.segs.slice(0, -1));
    if (!parent || parent.t !== "d") return MSG.pathNotFound;
    const existing = parent.k[name.toLowerCase()];
    if (existing?.t === "d") return MSG.accessDenied;
    if (existing?.t === "f" && existing.r) return MSG.accessDenied;
    if (existing?.t === "f" && existing.s) return MSG.accessDenied;
    const text = content.replace(/\r\n/g, "\n");
    if (existing && existing.t === "f") {
      existing.c = append ? existing.c + text : text;
      existing.m = Date.now();
    } else parent.k[name.toLowerCase()] = { t: "f", n: name, c: text, m: Date.now() };
    parent.m = Date.now();
    this.dirty = true;
    return null;
  }

  /** Trouve un script .bat/.cmd ou un programme. */
  private findProgram(name: string): { kind: "batch"; node: FileNode; path: string } | { kind: "exe"; base: string } | null {
    const lower = name.toLowerCase();
    const tryPaths = /\.(bat|cmd|exe)$/i.test(lower) ? [name] : [name + ".bat", name + ".cmd", name + ".exe"];
    const dirs = [this.cwd, ["Windows", "System32"], ["Windows"]];
    for (const d of dirs) {
      for (const p of tryPaths) {
        const r = parsePath(p, d);
        if ("error" in r) continue;
        const n = getNode(this.fs, r.segs);
        if (n && n.t === "f") {
          if (/\.(bat|cmd)$/i.test(n.n)) return { kind: "batch", node: n, path: showPath(realSegs(this.fs, r.segs)) };
          if (/\.exe$/i.test(n.n)) return { kind: "exe", base: n.n.replace(/\.exe$/i, "").toLowerCase() };
        }
      }
      if (name.includes("\\")) break;
    }
    return null;
  }

  private async dispatch(line: string, ctx: Ctx): Promise<number> {
    const w = ctx.out.write.bind(ctx.out);
    // Lecteur seul « C: » / « D: »
    if (/^[a-zA-Z]:$/.test(line)) {
      if (line[0].toUpperCase() === "C") return 0;
      w(MSG.driveNotFound + "\n");
      return (this.errorlevel = 1);
    }
    if (line.startsWith("@")) line = line.slice(1).trimStart();
    if (!line) return 0;
    if (line.startsWith("::") || line.startsWith(":")) return 0;

    const firstTok = tokenize(line)[0] ?? "";
    let name: string;
    let rest: string;
    const m = /^[^\s\\/.,;=+(]+/.exec(line);
    name = (m ? m[0] : firstTok).toLowerCase();
    rest = line.slice(m ? m[0].length : firstTok.length);

    // Programme ou script désigné avec son extension (ex. « script.bat », « notepad.exe »)
    const ft = firstTok.toLowerCase();
    if (ft !== name && /\.(bat|cmd|exe)$/.test(ft)) {
      const prog = this.findProgram(firstTok);
      const after = line.slice(line.indexOf(firstTok) + firstTok.length + (line.startsWith('"') ? 1 : 0));
      if (prog?.kind === "batch") return this.runBatch(prog.node, prog.path, after, ctx);
      if (prog?.kind === "exe") {
        name = prog.base;
        rest = after;
      } else {
        w(MSG.notRecognized(firstTok) + "\n");
        return (this.errorlevel = 9009);
      }
    }

    const { flags, args } = splitArgs(rest);
    if (flags.has("?") && name !== "echo") {
      const u = USAGE[name === "chdir" ? "cd" : name === "mkdir" ? "md" : name === "rmdir" ? "rd" : name === "erase" ? "del" : name];
      w((u ?? HELP.find(([c]) => c.toLowerCase() === name)?.[1] ?? MSG.notRecognized(name)) + "\n");
      return 0;
    }

    const code = await this.command(name, rest, flags, args, ctx);
    if (code !== -1) {
      this.errorlevel = code;
      return code;
    }
    // Pas une commande interne : script désigné par un chemin (« .\\test ») ou par son nom
    const prog = (ft.includes("\\") ? this.findProgram(firstTok) : null) ?? this.findProgram(name);
    if (prog?.kind === "batch" && ft.includes("\\")) return this.runBatch(prog.node, prog.path, line.slice(line.indexOf(firstTok) + firstTok.length), ctx);
    if (prog?.kind === "batch") return this.runBatch(prog.node, prog.path, rest, ctx);
    w(MSG.notRecognized(firstTok.replace(/^"(.*)"$/, "$1")) + "\n");
    return (this.errorlevel = 9009);
  }

  /* ─────────────── Commandes ─────────────── */

  // eslint-disable-next-line complexity
  private async command(name: string, rest: string, flags: Set<string>, args: string[], ctx: Ctx): Promise<number> {
    const { io } = ctx;
    const w = (s: string) => ctx.out.write(s);
    const ln = (s = "") => w(s + "\n");

    switch (name) {
      case "cls":
        io.clear();
        return 0;

      case "ver":
        ln();
        ln(`Microsoft Windows [version ${VERSION}]`);
        return 0;

      case "echo": {
        const t = rest.replace(/^[\s]/, "");
        if (/^[.:;/\\(+[\]]/.test(rest)) {
          ln(rest.slice(1));
          return 0;
        }
        if (!t.trim()) {
          ln(`ECHO est ${this.echoOn ? "activé" : "désactivé"}.`);
          return 0;
        }
        if (/^on$/i.test(t.trim())) {
          this.echoOn = true;
          return 0;
        }
        if (/^off$/i.test(t.trim())) {
          this.echoOn = false;
          return 0;
        }
        ln(t.replace(/\s+$/, ""));
        return 0;
      }

      case "rem":
        return 0;

      case "title":
        this.title = rest.trim() || null;
        io.setTitle(this.title || "");
        this.dirty = true;
        return 0;

      case "color": {
        const c = args[0]?.toUpperCase();
        if (!c) {
          this.color = null;
          io.setColor(null);
          this.dirty = true;
          return 0;
        }
        if (!/^[0-9A-F]{1,2}$/.test(c)) {
          ln(USAGE.color);
          return 1;
        }
        const code = c.length === 1 ? "0" + c : c;
        if (code[0] === code[1]) return 1;
        this.color = code;
        io.setColor(code);
        this.dirty = true;
        return 0;
      }

      case "prompt":
        this.promptFmt = rest.trim() || "$P$G";
        this.setEnv("PROMPT", this.promptFmt);
        return 0;

      case "cd":
      case "chdir": {
        const target = rest.replace(/\/d\s*/i, "").trim().replace(/^"(.*)"$/, "$1");
        if (!target) {
          ln(this.cwdPath);
          return 0;
        }
        if (/^[a-zA-Z]:$/.test(target)) {
          if (target[0].toUpperCase() !== "C") {
            ln(MSG.driveNotFound);
            return 1;
          }
          ln(this.cwdPath);
          return 0;
        }
        const r = parsePath(target, this.cwd);
        if ("error" in r) {
          ln(MSG.driveNotFound);
          return 1;
        }
        const n = getNode(this.fs, r.segs);
        if (!n) {
          ln(MSG.pathNotFound);
          return 1;
        }
        if (n.t !== "d") {
          ln(MSG.invalidDir);
          return 1;
        }
        this.cwd = realSegs(this.fs, r.segs);
        this.dirty = true;
        return 0;
      }

      case "dir":
        return this.dir(args, flags, ctx);

      case "tree":
        return this.tree(args, flags, ctx);

      case "md":
      case "mkdir": {
        if (!args.length) {
          ln(MSG.syntax);
          return 1;
        }
        let code = 0;
        for (const a of args) {
          const r = parsePath(a, this.cwd);
          if ("error" in r) {
            ln(MSG.driveNotFound);
            code = 1;
            continue;
          }
          if (r.segs.some((s) => INVALID_NAME.test(s))) {
            ln(MSG.badName);
            code = 1;
            continue;
          }
          const exists = getNode(this.fs, r.segs);
          if (exists) {
            ln(`Un sous-répertoire ou un fichier ${a} existe déjà.`);
            code = 1;
            continue;
          }
          let cur: DirNode = this.fs;
          for (const s of r.segs) {
            const k = s.toLowerCase();
            const nx: Node | undefined = cur.k[k];
            if (nx && nx.t === "f") {
              ln(MSG.badName);
              code = 1;
              break;
            }
            if (!nx) {
              cur.k[k] = { t: "d", n: s, k: {}, m: Date.now() };
              cur.m = Date.now();
            }
            cur = cur.k[k] as DirNode;
          }
          this.dirty = true;
        }
        return code;
      }

      case "rd":
      case "rmdir": {
        if (!args.length) {
          ln(MSG.syntax);
          return 1;
        }
        let code = 0;
        for (const a of args) {
          const r = parsePath(a, this.cwd);
          if ("error" in r) {
            ln(MSG.driveNotFound);
            code = 1;
            continue;
          }
          const n = getNode(this.fs, r.segs);
          if (!n) {
            ln(MSG.fileNotFound);
            code = 2;
            continue;
          }
          if (n.t !== "d") {
            ln(MSG.invalidDir);
            code = 267;
            continue;
          }
          if (!r.segs.length || ["windows", "users", "program files"].includes(r.segs.join("\\").toLowerCase())) {
            ln(MSG.accessDenied);
            code = 5;
            continue;
          }
          const isCwd = (this.cwd.join("\\") + "\\").toLowerCase().startsWith((r.segs.join("\\") + "\\").toLowerCase());
          if (isCwd) {
            ln("Le processus ne peut pas accéder au fichier car ce fichier est utilisé par un autre processus.");
            code = 32;
            continue;
          }
          if (Object.keys(n.k).length && !flags.has("s")) {
            ln(MSG.notEmpty);
            code = 145;
            continue;
          }
          if (flags.has("s") && !flags.has("q")) {
            w(`${a}, Êtes-vous sûr (O/N) ? `);
            const ans = await io.readLine();
            if (ans === null || !/^o/i.test(ans.trim())) continue;
          }
          const parent = getNode(this.fs, r.segs.slice(0, -1)) as DirNode;
          delete parent.k[r.segs[r.segs.length - 1].toLowerCase()];
          parent.m = Date.now();
          this.dirty = true;
        }
        return code;
      }

      case "type": {
        if (!args.length) {
          ln(MSG.syntax);
          return 1;
        }
        let code = 0;
        for (const a of args) {
          const r = parsePath(a, this.cwd);
          if ("error" in r) {
            ln(MSG.driveNotFound);
            code = 1;
            continue;
          }
          const n = getNode(this.fs, r.segs);
          if (!n) {
            ln(MSG.fileNotFound);
            ln(`Erreur lors du traitement de : ${a}.`);
            code = 1;
            continue;
          }
          if (n.t === "d") {
            ln(MSG.accessDenied);
            code = 1;
            continue;
          }
          if (args.length > 1) ln(`\n${a}\n\n`);
          if (n.s) w("MZ\u0090\u0003\u0004\uFFFF\u00B8@\u000E\u001F\u00BA\u000E\u00B4\t\u00CD!\u00B8\u0001L\u00CD!This program cannot be run in DOS mode.\n");
          else w(n.c.endsWith("\n") || !n.c ? n.c : n.c + "\n");
        }
        return code;
      }

      case "copy":
        return this.copyMove(args, flags, ctx, false);
      case "move":
        return this.copyMove(args, flags, ctx, true);

      case "del":
      case "erase":
        return this.del(args, flags, ctx);

      case "ren":
      case "rename": {
        if (args.length !== 2) {
          ln(MSG.syntax);
          return 1;
        }
        const r = parsePath(args[0], this.cwd);
        if ("error" in r) {
          ln(MSG.driveNotFound);
          return 1;
        }
        if (/[\\/]/.test(args[1]) || INVALID_NAME.test(args[1])) {
          ln(MSG.syntax);
          return 1;
        }
        const parent = getNode(this.fs, r.segs.slice(0, -1));
        if (!parent || parent.t !== "d") {
          ln(MSG.pathNotFound);
          return 1;
        }
        const last = r.segs[r.segs.length - 1];
        const targets = hasWildcard(last) ? Object.values(parent.k).filter((n) => wildcard(last).test(n.n)) : parent.k[last.toLowerCase()] ? [parent.k[last.toLowerCase()]] : [];
        if (!targets.length) {
          ln("Un fichier avec le même nom existe déjà, ou le fichier est introuvable.");
          return 1;
        }
        for (const n of targets) {
          let newName = args[1];
          if (hasWildcard(newName)) {
            // « ren *.txt *.bak » : remplacement de l'extension
            const ext = newName.replace(/^\*/, "");
            newName = n.n.replace(/\.[^.]*$/, "") + ext;
          }
          if (parent.k[newName.toLowerCase()] && newName.toLowerCase() !== n.n.toLowerCase()) {
            ln("Un fichier avec le même nom existe déjà, ou le fichier est introuvable.");
            return 1;
          }
          delete parent.k[n.n.toLowerCase()];
          n.n = newName;
          parent.k[newName.toLowerCase()] = n;
        }
        parent.m = Date.now();
        this.dirty = true;
        return 0;
      }

      case "attrib": {
        const ops = tokenize(rest).filter((t) => /^[+-][rhsa]$/i.test(t));
        const target = tokenize(rest).find((t) => !/^[+-][rhsa]$/i.test(t) && !t.startsWith("/")) || "*";
        const r = parsePath(target, this.cwd);
        if ("error" in r) {
          ln(MSG.driveNotFound);
          return 1;
        }
        const last = r.segs[r.segs.length - 1] ?? "*";
        const parent = hasWildcard(last) || !r.segs.length ? getNode(this.fs, hasWildcard(last) ? r.segs.slice(0, -1) : r.segs) : getNode(this.fs, r.segs.slice(0, -1));
        if (!parent || parent.t !== "d") {
          ln(MSG.pathNotFound);
          return 1;
        }
        const list = hasWildcard(last) ? Object.values(parent.k).filter((n) => n.t === "f" && wildcard(last).test(n.n)) : [parent.k[last.toLowerCase()]].filter(Boolean);
        if (!list.length) {
          ln(`Fichier introuvable - ${target}`);
          return 1;
        }
        for (const n of list) {
          for (const o of ops) {
            const on = o[0] === "+";
            const a = o[1].toLowerCase();
            if (a === "h") n.h = on || undefined;
            if (a === "r") n.r = on || undefined;
          }
          if (!ops.length) {
            const base = hasWildcard(last) ? r.segs.slice(0, -1) : r.segs.slice(0, -1);
            ln(`${n.t === "f" ? "A" : " "}    ${n.h ? "H" : " "}${n.r ? "R" : " "}       ${showPath(realSegs(this.fs, [...base, n.n]))}`);
          }
        }
        if (ops.length) this.dirty = true;
        return 0;
      }

      case "date":
        if (flags.has("t")) {
          ln(fmtDate(Date.now()));
          return 0;
        }
        ln(`La date du jour est : ${fmtDate(Date.now())}`);
        w("Entrez la nouvelle date : (jj-mm-aa) ");
        {
          const v = await io.readLine();
          if (v && v.trim()) ln(MSG.privilege);
        }
        return 0;

      case "time":
        if (flags.has("t")) {
          ln(fmtTime(Date.now()));
          return 0;
        }
        {
          const d = new Date();
          ln(`L’heure actuelle est : ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())},${pad2(Math.floor(d.getMilliseconds() / 10))}`);
          w("Entrez la nouvelle heure : ");
          const v = await io.readLine();
          if (v && v.trim()) ln(MSG.privilege);
        }
        return 0;

      case "vol":
        ln(" Le volume dans le lecteur C n’a pas de nom.");
        ln(` Le numéro de série du volume est ${SERIAL}`);
        return 0;

      case "whoami":
        if (flags.has("all") || flags.has("user")) {
          ln();
          ln("INFORMATIONS SUR L’UTILISATEUR");
          ln("-------------------------------");
          ln();
          ln("Nom d’utilisateur          SID");
          ln("========================== ==============================================");
          ln(`${(HOST.toLowerCase() + "\\" + this.username).padEnd(26)} S-1-5-21-3623811015-3361044348-30300820-${1000 + (hashCode(this.username) % 900)}`);
          return 0;
        }
        ln(`${HOST.toLowerCase()}\\${this.username.toLowerCase()}`);
        return 0;

      case "hostname":
        ln(HOST);
        return 0;

      case "set":
        return this.set(rest, ctx);

      case "path":
        if (rest.trim()) {
          this.setEnv("Path", rest.trim().replace(/^=/, ""));
          return 0;
        }
        ln(`PATH=${this.getEnv("PATH")}`);
        return 0;

      case "help": {
        const topic = args[0]?.toLowerCase();
        if (topic) {
          const u = USAGE[topic];
          const h = HELP.find(([c]) => c.toLowerCase() === topic);
          if (!u && !h) {
            ln("Cette commande n’est pas prise en charge par l’utilitaire d’aide. Essayez « " + topic + " /? ».");
            return 1;
          }
          ln(u ?? h![1]);
          return 0;
        }
        ln("Pour plus d’informations sur une commande spécifique, entrez HELP suivi de la commande");
        for (const [c, d] of HELP) ln(`${c.padEnd(15)}${d}`);
        ln();
        ln("Pour plus d’informations sur les outils, consultez la référence en ligne de commande dans l’aide en ligne.");
        return 0;
      }

      case "exit": {
        const code = Number(args.find((a) => /^-?\d+$/.test(a)) ?? 0);
        if (ctx.batch && flags.has("b")) {
          ctx.batch.exit = true;
          ctx.batch.exitCode = code;
          return code;
        }
        io.exit();
        return code;
      }

      case "cmd":
        if (flags.has("c") || flags.has("k")) {
          const inner = rest.replace(/^\s*\/[ck]\s*/i, "").replace(/^"(.*)"$/, "$1");
          return this.exec(inner, ctx);
        }
        ln(BANNER);
        return 0;

      case "pause": {
        w("Appuyez sur une touche pour continuer... ");
        const k = await io.readKey();
        ln(k === "^C" ? "^C" : "");
        return 0;
      }

      case "timeout": {
        const t = Number(args[0]);
        const secs = Number.isFinite(t) ? Math.max(-1, Math.min(99999, Math.trunc(t))) : NaN;
        if (Number.isNaN(secs)) {
          ln("ERREUR : syntaxe incorrecte. Valeur par défaut pour /T : 1 à 99999.");
          return 1;
        }
        let remaining = secs;
        const nobreak = flags.has("nobreak");
        let pressed = false;
        if (!nobreak) io.readKey().then(() => (pressed = true));
        while (remaining > 0 && !pressed && !io.cancelled()) {
          w(`\rAttendre ${remaining} secondes, appuyez sur une touche pour continuer ...`);
          await sleep(1000);
          remaining--;
        }
        w(`\rAttendre 0 secondes, appuyez sur une touche pour continuer ...\n`);
        return 0;
      }

      case "ipconfig":
        return this.ipconfig(flags, ctx);

      case "ping":
        return this.ping(tokenize(rest), ctx);

      case "tracert":
        return this.tracert(args, ctx);

      case "nslookup": {
        const host = args[0];
        ln(`Serveur :   UnKnown`);
        ln(`Address:  ${GATEWAY}`);
        ln();
        if (!host) {
          ln("> (mode interactif non pris en charge dans le simulateur)");
          return 0;
        }
        const ip = resolveHost(host);
        if (!ip) {
          ln(`*** UnKnown ne parvient pas à trouver ${host} : Non-existent domain`);
          return 1;
        }
        ln("Réponse ne faisant pas autorité :");
        ln(`Nom :    ${host.toLowerCase()}`);
        ln(`Address:  ${ip}`);
        ln();
        return 0;
      }

      case "netstat":
        ln();
        ln("Connexions actives");
        ln();
        ln("  Proto  Adresse locale         Adresse distante       État");
        ln(`  TCP    127.0.0.1:5939         ${HOST}:49674    ESTABLISHED`);
        ln(`  TCP    ${LOCAL_IP}:49702     20.199.120.85:https    ESTABLISHED`);
        ln(`  TCP    ${LOCAL_IP}:49755     142.250.179.110:https  ESTABLISHED`);
        ln(`  TCP    ${LOCAL_IP}:49812     140.82.121.4:https     TIME_WAIT`);
        ln(`  TCP    ${LOCAL_IP}:50122     52.97.146.162:https    CLOSE_WAIT`);
        return 0;

      case "getmac":
        ln();
        ln("Adresse physique    Nom du transport");
        ln("=================== ==========================================================");
        ln("3C-52-82-4A-1F-9B   \\Device\\Tcpip_{5D3E7A10-6B2F-4C9E-9A11-2F0B8E7C4D21}");
        return 0;

      case "arp":
        ln();
        ln(`Interface : ${LOCAL_IP} --- 0xc`);
        ln("  Adresse Internet      Adresse physique      Type");
        ln(`  ${GATEWAY.padEnd(22)}e4-3e-d7-12-a0-01     dynamique`);
        ln("  192.168.1.255         ff-ff-ff-ff-ff-ff     statique");
        ln("  224.0.0.22            01-00-5e-00-00-16     statique");
        ln("  239.255.255.250       01-00-5e-7f-ff-fa     statique");
        return 0;

      case "systeminfo": {
        w("Chargement des informations de l’ordinateur...");
        await sleep(600);
        w("\r");
        const boot = new Date(Date.now() - 3 * 3600_000);
        const rows: [string, string][] = [
          ["Nom de l’hôte", HOST],
          ["Nom du système d’exploitation", "Microsoft Windows 10 Professionnel"],
          ["Version du système", `${VERSION} N/A version 19045`],
          ["Fabricant du système d’exploitation", "Microsoft Corporation"],
          ["Configuration du système d’exploitation", "Station de travail autonome"],
          ["Type de build du système d’exploitation", "Multiprocessor Free"],
          ["Propriétaire enregistré", this.username],
          ["Date d’installation originale", "14/09/2025, 10:12:44"],
          ["Heure de démarrage du système", `${fmtDate(boot.getTime())}, ${fmtTime(boot.getTime())}:12`],
          ["Fabricant du système", "Academia Systems"],
          ["Modèle du système", "Poste Étudiant v2"],
          ["Type du système", "x64-based PC"],
          ["Processeur(s)", "1 processeur(s) installé(s).\n                                            [01] : Intel64 Family 6 Model 140 ~2803 MHz"],
          ["Version du BIOS", "Academia BIOS 1.24, 03/02/2025"],
          ["Répertoire Windows", "C:\\Windows"],
          ["Répertoire système", "C:\\Windows\\system32"],
          ["Périphérique d’amorçage", "\\Device\\HarddiskVolume1"],
          ["Option régionale du système", "fr;Français (France)"],
          ["Paramètres régionaux d’entrée", "fr;Français (France)"],
          ["Fuseau horaire", "(UTC+02:00) Harare, Pretoria"],
          ["Mémoire physique totale", "16 214 Mo"],
          ["Mémoire physique disponible", "9 842 Mo"],
          ["Domaine", "WORKGROUP"],
          ["Serveur d’ouverture de session", `\\\\${HOST}`],
          ["Carte(s) réseau", "1 carte(s) réseau installée(s).\n                                            [01] : Intel(R) Ethernet Connection I219-V"],
        ];
        for (const [k, v] of rows) ln(`${(k + ":").padEnd(44)}${v}`);
        return 0;
      }

      case "tasklist": {
        ln();
        ln("Nom de l’image                 PID Nom de la session  Numéro de s Utilisation");
        ln("========================= ======== ================ =========== ============");
        for (const [pid, n] of [...this.procs.entries()].sort((a, b) => a[0] - b[0])) {
          const sess = pid < 600 ? "Services" : "Console";
          const mem = `${fmtNum(((hashCode(n) % 90000) + 900) | 0)} Ko`;
          ln(`${n.padEnd(25)} ${String(pid).padStart(8)} ${sess.padEnd(16)} ${String(pid < 600 ? 0 : 1).padStart(11)} ${mem.padStart(12)}`);
        }
        return 0;
      }

      case "taskkill": {
        const toks = tokenize(rest);
        const im = toks[toks.findIndex((t) => /^\/im$/i.test(t)) + 1];
        const pid = toks[toks.findIndex((t) => /^\/pid$/i.test(t)) + 1];
        if (!toks.some((t) => /^\/(im|pid)$/i.test(t)) || (!im && !pid)) {
          ln("ERREUR : syntaxe incorrecte. Tapez « TASKKILL /? » pour afficher la syntaxe.");
          return 1;
        }
        const entries = [...this.procs.entries()].filter(([p, n]) => (im ? wildcard(im).test(n) : String(p) === pid));
        if (!entries.length) {
          ln(`Erreur : le processus « ${im ?? pid} » est introuvable.`);
          return 128;
        }
        for (const [p, n] of entries) {
          if (p < 1000 || n === "cmd.exe" || n === "explorer.exe") {
            ln(`Erreur : impossible d’arrêter le processus « ${n} » de PID ${p}.\nRaison : Accès refusé.`);
            continue;
          }
          this.procs.delete(p);
          ln(`Opération réussie : le processus « ${n} » de PID ${p} a été arrêté.`);
        }
        return 0;
      }

      case "shutdown": {
        if (flags.has("a")) {
          ln("Impossible d’annuler l’arrêt du système, car aucun arrêt n’était en cours.(1116)");
          return 1116;
        }
        if (!flags.has("s") && !flags.has("r") && !flags.has("l")) {
          ln("Utilisation : shutdown [/l | /s | /r | /a] [/t xxx]\n\n    /s   Arrêter l’ordinateur.\n    /r   Arrêter et redémarrer l’ordinateur.\n    /l   Fermer la session.\n    /a   Annuler un arrêt du système.");
          return 0;
        }
        ln("Vous allez être déconnecté. Windows va s’arrêter dans moins d’une minute.");
        ln("(Simulation : votre ordinateur ne s’éteindra pas réellement.)");
        await sleep(2500);
        if (flags.has("r")) {
          io.clear();
          ctx.out.write(BANNER + "\n");
          this.cwd = ["Users", this.username];
          return 0;
        }
        io.exit();
        return 0;
      }

      case "chkdsk":
      case "sfc":
      case "diskpart":
      case "format":
        ln("Accès refusé, car vous ne disposez pas de privilèges suffisants.");
        ln("Vous devez appeler cet utilitaire en mode élevé.");
        return 5;

      case "where": {
        if (!args.length) {
          ln("ERREUR : syntaxe incorrecte. Tapez « WHERE /? » pour afficher la syntaxe.");
          return 2;
        }
        const pat = wildcard(/\.[a-z]+$/i.test(args[0]) || hasWildcard(args[0]) ? args[0] : args[0] + ".*");
        const found: string[] = [];
        for (const d of [this.cwd, ["Windows", "System32"], ["Windows"]]) {
          const n = getNode(this.fs, d);
          if (n?.t === "d") for (const c of Object.values(n.k)) if (c.t === "f" && pat.test(c.n)) found.push(showPath(realSegs(this.fs, [...d, c.n])));
        }
        if (!found.length) {
          ln("INFO : impossible de trouver des fichiers pour le(s) modèle(s) spécifié(s).");
          return 1;
        }
        [...new Set(found)].forEach((f) => ln(f));
        return 0;
      }

      case "doskey":
        if (flags.has("history")) {
          this.history.forEach((h) => ln(h));
          return 0;
        }
        return 0;

      case "find":
      case "findstr":
        return this.find(name, rest, ctx);

      case "sort": {
        const text = args[0] ? this.readFile(args[0]) : ctx.stdin;
        if (text === null) {
          ln(MSG.fileNotFound);
          return 1;
        }
        const lines = (text ?? "").split("\n").filter((l, i, a) => l || i < a.length - 1);
        lines.sort((a, b) => a.localeCompare(b, "fr", { sensitivity: "base" }));
        if (flags.has("r")) lines.reverse();
        lines.forEach((l) => ln(l));
        return 0;
      }

      case "more": {
        const text = args[0] ? this.readFile(args[0]) : ctx.stdin;
        if (text === null) {
          ln(`Impossible d’accéder au fichier ${args[0]}`);
          return 1;
        }
        w(text && !text.endsWith("\n") ? text + "\n" : text ?? "");
        return 0;
      }

      case "clip":
        if (ctx.stdin && typeof navigator !== "undefined") navigator.clipboard?.writeText(ctx.stdin).catch(() => {});
        return 0;

      case "fc": {
        if (args.length < 2) {
          ln("FC : nombre de fichiers insuffisant.");
          return 2;
        }
        const a = this.readFile(args[0]);
        const b = this.readFile(args[1]);
        if (a === null || b === null) {
          ln(`FC : impossible d’ouvrir ${a === null ? args[0] : args[1]} - Ce fichier ou ce dossier n’existe pas`);
          return 2;
        }
        ln(`Comparaison des fichiers ${args[0].toUpperCase()} et ${args[1].toUpperCase()}`);
        const la = a.split("\n");
        const lb = b.split("\n");
        let diff = false;
        for (let i = 0; i < Math.max(la.length, lb.length); i++) {
          if ((la[i] ?? "") !== (lb[i] ?? "")) {
            diff = true;
            ln(`***** ${args[0].toUpperCase()}`);
            ln(la[i] ?? "");
            ln(`***** ${args[1].toUpperCase()}`);
            ln(lb[i] ?? "");
            ln("*****");
            ln();
          }
        }
        if (!diff) ln("FC : aucune différence trouvée");
        ln();
        return diff ? 1 : 0;
      }

      case "notepad":
      case "edit": {
        const p = args[0];
        if (!p) {
          io.openEditor({ title: "Sans titre - Bloc-notes", content: "", save: () => {} });
          return 0;
        }
        const target = /\.[^\\.]+$/.test(p) ? p : p + ".txt";
        const r = parsePath(target, this.cwd);
        if ("error" in r) {
          ln(MSG.driveNotFound);
          return 1;
        }
        const n = getNode(this.fs, r.segs);
        if (n?.t === "d") {
          ln(MSG.accessDenied);
          return 1;
        }
        const parent = getNode(this.fs, r.segs.slice(0, -1));
        if (!parent || parent.t !== "d") {
          ln(MSG.pathNotFound);
          return 1;
        }
        const display = realSegs(this.fs, r.segs);
        io.openEditor({
          title: `${display[display.length - 1]} - Bloc-notes`,
          content: n?.t === "f" ? n.c : "",
          save: (text) => {
            const err = this.writeFile(showPath(display), text);
            if (err) io.notify(err);
          },
        });
        return 0;
      }

      case "start":
      case "explorer":
      case "calc":
      case "mspaint":
      case "write":
      case "wordpad":
      case "control":
      case "taskmgr":
      case "regedit":
      case "msconfig": {
        const target = name === "start" ? args[0] : name;
        if (name === "start" && target && /\.(txt|bat|cmd|log|ini|csv)$/i.test(target)) return this.command("notepad", ` ${target}`, new Set(), [target], ctx);
        if (name === "start" && !target) {
          io.notify("Une nouvelle fenêtre d’invite de commandes ne peut pas être ouverte dans le simulateur.");
          return 0;
        }
        io.notify(`${target} : les applications graphiques ne sont pas disponibles dans le simulateur.`);
        return 0;
      }

      case "if":
        return this.ifCmd(rest, ctx);

      case "for":
        return this.forCmd(rest, ctx);

      case "goto": {
        if (!ctx.batch) return 0;
        const label = args[0]?.replace(/^:/, "").toLowerCase();
        if (label === "eof") {
          ctx.batch.exit = true;
          return 0;
        }
        const idx = ctx.batch.lines.findIndex((l) => l.trim().toLowerCase().replace(/^:/, "") === label && l.trim().startsWith(":"));
        if (idx < 0) {
          ln(`Le système ne trouve pas l’étiquette du lot spécifiée - ${args[0]}`);
          ctx.batch.exit = true;
          return 1;
        }
        ctx.batch.pc = idx;
        return 0;
      }

      case "call": {
        const t = tokenize(rest)[0];
        if (!t) return 0;
        if (t.startsWith(":") && ctx.batch) {
          const sub: BatchCtx = { ...ctx.batch, args: [t, ...tokenize(rest).slice(1)], pc: 0, exit: false, exitCode: null };
          const idx = ctx.batch.lines.findIndex((l) => l.trim().toLowerCase() === t.toLowerCase());
          if (idx < 0) {
            ln(`Le système ne trouve pas l’étiquette du lot spécifiée - ${t.slice(1)}`);
            return 1;
          }
          sub.pc = idx + 1;
          return this.loopBatch(sub, ctx);
        }
        return this.exec(rest.trim(), ctx);
      }

      case "shift":
        if (ctx.batch) ctx.batch.args.splice(1, 1);
        return 0;

      case "setlocal":
      case "endlocal":
      case "chcp":
        if (name === "chcp") ln("Page de codes active : 850");
        return 0;

      default:
        return -1;
    }
  }

  /* ─────────────── DIR ─────────────── */

  private dir(args: string[], flags: Set<string>, ctx: Ctx): number {
    const ln = (s = "") => ctx.out.write(s + "\n");
    const showHidden = [...flags].some((f) => f.startsWith("a"));
    const bare = flags.has("b");
    const wide = flags.has("w");
    const recursive = flags.has("s");
    const target = args[0] ?? ".";
    const r = parsePath(target, this.cwd);
    if ("error" in r) {
      ln(MSG.driveNotFound);
      return 1;
    }
    let dirSegs = r.segs;
    let pattern: RegExp | null = null;
    const node = getNode(this.fs, r.segs);
    if (!node || node.t === "f") {
      const last = r.segs[r.segs.length - 1];
      dirSegs = r.segs.slice(0, -1);
      pattern = wildcard(last ?? "*");
      const parent = getNode(this.fs, dirSegs);
      if (!parent || parent.t !== "d") {
        if (!bare) {
          ln(" Le volume dans le lecteur C n’a pas de nom.");
          ln(` Le numéro de série du volume est ${SERIAL}`);
          ln();
        }
        ln(MSG.pathNotFound);
        return 1;
      }
    }

    let totalFiles = 0;
    let totalBytes = 0;
    let anyFound = false;
    const header = () => {
      ln(" Le volume dans le lecteur C n’a pas de nom.");
      ln(` Le numéro de série du volume est ${SERIAL}`);
    };
    if (!bare) header();

    const walk = (segs: string[]) => {
      const d = getNode(this.fs, segs) as DirNode;
      const entries = Object.values(d.k)
        .filter((n) => (showHidden || !n.h) && (!pattern || pattern.test(n.n)))
        .sort((a, b) => a.n.localeCompare(b.n, "fr", { sensitivity: "base" }));
      const isRoot = segs.length === 0;
      const dirs = entries.filter((e) => e.t === "d");
      const files = entries.filter((e) => e.t === "f") as FileNode[];
      const display = showPath(realSegs(this.fs, segs));
      if (entries.length || !recursive) {
        if (bare) {
          for (const e of entries) ln(recursive ? `${display === "C:\\" ? "C:" : display}\\${e.n}` : e.n);
        } else if (entries.length || !pattern) {
          anyFound = anyFound || entries.length > 0;
          ln();
          ln(` Répertoire de ${display}`);
          ln();
          const showDots = !isRoot && !pattern;
          if (wide) {
            const names = [...(showDots ? ["[.]", "[..]"] : []), ...entries.map((e) => (e.t === "d" ? `[${e.n}]` : e.n))];
            const colW = Math.max(16, ...names.map((n) => n.length + 2));
            const perLine = Math.max(1, Math.floor(80 / colW));
            for (let i = 0; i < names.length; i += perLine) ln(names.slice(i, i + perLine).map((n) => n.padEnd(colW)).join("").trimEnd());
          } else {
            if (showDots) {
              ln(`${fmtDate(d.m)}  ${fmtTime(d.m)}    <DIR>          .`);
              ln(`${fmtDate(d.m)}  ${fmtTime(d.m)}    <DIR>          ..`);
            }
            for (const e of entries) {
              if (e.t === "d") ln(`${fmtDate(e.m)}  ${fmtTime(e.m)}    <DIR>          ${e.n}`);
              else ln(`${fmtDate(e.m)}  ${fmtTime(e.m)}${fmtNum(size(e)).padStart(18)} ${e.n}`);
            }
          }
          const bytes = files.reduce((a, f) => a + size(f), 0);
          totalFiles += files.length;
          totalBytes += bytes;
          ln(`${String(files.length).padStart(16)} fichier(s)${fmtNum(bytes).padStart(15)} octets`);
          if (!recursive) ln(`${String(dirs.length + (showDots ? 2 : 0)).padStart(16)} Rép(s)${fmtNum(Math.max(0, BASE_FREE - size(this.fs))).padStart(16)} octets libres`);
        }
      }
      if (recursive) {
        const sub = Object.values(d.k)
          .filter((n) => n.t === "d" && (showHidden || !n.h))
          .sort((a, b) => a.n.localeCompare(b.n, "fr", { sensitivity: "base" }));
        for (const s of sub) walk([...segs, s.n]);
      }
    };
    walk(dirSegs);

    if (recursive && !bare) {
      ln();
      ln("     Total des fichiers listés :");
      ln(`${String(totalFiles).padStart(16)} fichier(s)${fmtNum(totalBytes).padStart(15)} octets`);
      ln(`${"0".padStart(16)} Rép(s)${fmtNum(Math.max(0, BASE_FREE - size(this.fs))).padStart(16)} octets libres`);
    }
    if (pattern && !anyFound && !bare && !recursive) {
      ln("Fichier introuvable");
      return 1;
    }
    return 0;
  }

  /* ─────────────── TREE ─────────────── */

  private tree(args: string[], flags: Set<string>, ctx: Ctx): number {
    const ln = (s = "") => ctx.out.write(s + "\n");
    const r = parsePath(args[0] ?? ".", this.cwd);
    if ("error" in r) {
      ln(MSG.driveNotFound);
      return 1;
    }
    const node = getNode(this.fs, r.segs);
    ln("Structure du dossier");
    ln(`Le numéro de série du volume est ${SERIAL}`);
    if (!node || node.t !== "d") {
      ln(`Chemin d’accès non valide - ${args[0] ? showPath(r.segs).toUpperCase() : "\\"}`);
      ln("Il n’existe aucun sous-dossier");
      return 1;
    }
    const ascii = flags.has("a");
    const G = ascii ? { tee: "+---", last: "\\---", bar: "|   ", sp: "    " } : { tee: "├───", last: "└───", bar: "│   ", sp: "    " };
    ln(args[0] ? showPath(realSegs(this.fs, r.segs)).toUpperCase() : "C:.");
    let any = false;
    const walk = (d: DirNode, prefix: string) => {
      const kids = Object.values(d.k).filter((n) => !n.h).sort((a, b) => a.n.localeCompare(b.n, "fr", { sensitivity: "base" }));
      const subdirs = kids.filter((k) => k.t === "d") as DirNode[];
      if (flags.has("f")) {
        const files = kids.filter((k) => k.t === "f");
        for (const f of files) ln(prefix + (subdirs.length ? G.bar : G.sp) + f.n);
        if (files.length) ln(prefix + (subdirs.length ? G.bar : G.sp));
      }
      subdirs.forEach((s, i) => {
        any = true;
        const last = i === subdirs.length - 1;
        ln(prefix + (last ? G.last : G.tee) + s.n);
        walk(s, prefix + (last ? G.sp : G.bar));
      });
    };
    walk(node, "");
    if (!any) ln("Il n’existe aucun sous-dossier");
    ln();
    return 0;
  }

  /* ─────────────── COPY / MOVE / DEL ─────────────── */

  private async copyMove(args: string[], flags: Set<string>, ctx: Ctx, move: boolean): Promise<number> {
    const ln = (s = "") => ctx.out.write(s + "\n");
    const verb = move ? "déplacé(s)" : "copié(s)";
    if (!args.length) {
      ln(MSG.syntax);
      return 1;
    }
    // COPY CON fichier
    if (!move && args[0].toLowerCase() === "con") {
      if (!args[1]) {
        ln(MSG.syntax);
        return 1;
      }
      const lines: string[] = [];
      for (;;) {
        const l = await ctx.io.readLine();
        if (l === null) return 1;
        const z = l.indexOf("\u001a");
        const zz = l.indexOf("^Z");
        const cut = z >= 0 ? z : zz >= 0 ? zz : -1;
        if (cut >= 0) {
          if (cut > 0) lines.push(l.slice(0, cut));
          break;
        }
        lines.push(l);
      }
      const err = this.writeFile(args[1], lines.join("\n") + (lines.length ? "\n" : ""));
      if (err) {
        ln(err);
        return 1;
      }
      ln("        1 fichier(s) copié(s).");
      return 0;
    }

    const src = parsePath(args[0], this.cwd);
    if ("error" in src) {
      ln(MSG.driveNotFound);
      return 1;
    }
    const srcLast = src.segs[src.segs.length - 1] ?? "";
    const srcParent = getNode(this.fs, src.segs.slice(0, -1));
    let sources: { node: Node; parent: DirNode }[] = [];
    const srcNode = getNode(this.fs, src.segs);
    if (srcNode && srcNode.t === "d") {
      if (move) sources = [{ node: srcNode, parent: srcParent as DirNode }];
      else sources = Object.values(srcNode.k).filter((n) => n.t === "f").map((n) => ({ node: n, parent: srcNode }));
    } else if (srcParent && srcParent.t === "d") {
      const pat = hasWildcard(srcLast) ? wildcard(srcLast) : null;
      sources = Object.values(srcParent.k)
        .filter((n) => (pat ? pat.test(n.n) && n.t === "f" : n.n.toLowerCase() === srcLast.toLowerCase()))
        .map((n) => ({ node: n, parent: srcParent }));
    }
    if (!sources.length) {
      ln(move ? MSG.fileNotFound : `${MSG.fileNotFound}\n        0 fichier(s) ${verb}.`);
      return 1;
    }

    const dst = parsePath(args[1] ?? ".", this.cwd);
    if ("error" in dst) {
      ln(MSG.driveNotFound);
      return 1;
    }
    const dstNode = getNode(this.fs, dst.segs);
    let overwriteAll = flags.has("y");
    let count = 0;
    for (const { node, parent } of sources) {
      let targetDir: DirNode;
      let targetName: string;
      if (dstNode && dstNode.t === "d") {
        targetDir = dstNode;
        targetName = node.n;
      } else {
        const p = getNode(this.fs, dst.segs.slice(0, -1));
        if (!p || p.t !== "d") {
          ln(MSG.pathNotFound);
          return 1;
        }
        targetDir = p;
        targetName = dst.segs[dst.segs.length - 1];
        if (INVALID_NAME.test(targetName)) {
          ln(MSG.badName);
          return 1;
        }
        if (sources.length > 1 && !move) {
          // Concaténation (copy a.txt+b.txt c.txt) ou plusieurs → un fichier
          const all = sources.map((s) => (s.node.t === "f" ? s.node.c : "")).join("");
          this.writeFile(showPath([...realSegs(this.fs, dst.segs.slice(0, -1)), targetName]), all);
          sources.forEach((s) => ln(s.node.n));
          ln(`        1 fichier(s) ${verb}.`);
          return 0;
        }
      }
      if (targetDir === parent && targetName.toLowerCase() === node.n.toLowerCase()) {
        ln("Le fichier ne peut pas être copié sur lui-même.");
        ln(`        0 fichier(s) ${verb}.`);
        return 1;
      }
      // Déplacement d'un dossier dans lui-même ou du dossier courant
      if (move && node.t === "d") {
        const srcKey = (src.segs.join("\\") + "\\").toLowerCase();
        if ((dst.segs.join("\\") + "\\").toLowerCase().startsWith(srcKey) || (this.cwd.join("\\") + "\\").toLowerCase().startsWith(srcKey)) {
          ln(MSG.accessDenied);
          return 1;
        }
      }
      const existing = targetDir.k[targetName.toLowerCase()];
      if (existing && existing.t === "d" && node.t === "f") {
        targetDir = existing;
        targetName = node.n;
      }
      const ex2 = targetDir.k[targetName.toLowerCase()];
      if (ex2 && !overwriteAll) {
        ctx.out.write(`Remplacer ${showPath(realSegs(this.fs, [...dst.segs, ...(dstNode?.t === "d" ? [targetName] : [])]))} (Oui/Non/Tous) : `);
        const ans = (await ctx.io.readLine())?.trim().toLowerCase() ?? "n";
        if (ans.startsWith("t") || ans.startsWith("a")) overwriteAll = true;
        else if (!ans.startsWith("o") && !ans.startsWith("y")) continue;
      }
      if (sources.length > 1 || hasWildcard(srcLast)) ln(node.n);
      const copy = move ? node : (clone(node) as Node);
      copy.n = targetName;
      copy.m = move ? node.m : Date.now();
      if (move) delete parent.k[node.n.toLowerCase()];
      targetDir.k[targetName.toLowerCase()] = copy;
      targetDir.m = Date.now();
      count++;
      // Le dossier courant a pu être déplacé
      if (move && node.t === "d" && !getNode(this.fs, this.cwd)) this.cwd = [];
    }
    this.dirty = true;
    ln(`        ${count} ${move && sources[0].node.t === "d" ? "répertoire(s) déplacé(s)" : `fichier(s) ${verb}`}.`);
    return 0;
  }

  private async del(args: string[], flags: Set<string>, ctx: Ctx): Promise<number> {
    const ln = (s = "") => ctx.out.write(s + "\n");
    if (!args.length) {
      ln(MSG.syntax);
      return 1;
    }
    for (const a of args) {
      const r = parsePath(a, this.cwd);
      if ("error" in r) {
        ln(MSG.driveNotFound);
        continue;
      }
      const node = getNode(this.fs, r.segs);
      let parentSegs = r.segs.slice(0, -1);
      let pattern = r.segs[r.segs.length - 1] ?? "*";
      if (node && node.t === "d") {
        parentSegs = r.segs;
        pattern = "*";
      }
      const parent = getNode(this.fs, parentSegs);
      if (!parent || parent.t !== "d") {
        ln(MSG.pathNotFound);
        continue;
      }
      if (pattern === "*" || pattern === "*.*") {
        if (!flags.has("q")) {
          ctx.out.write(`${showPath(realSegs(this.fs, parentSegs))}\\*, Êtes-vous sûr (O/N) ? `);
          const ans = await ctx.io.readLine();
          if (ans === null || !/^o/i.test(ans.trim())) continue;
        }
      }
      const re = wildcard(pattern);
      const list = Object.values(parent.k).filter((n) => n.t === "f" && re.test(n.n) && (!n.h || [...flags].some((f) => f.startsWith("a"))));
      if (!list.length) {
        ln(`Impossible de trouver ${showPath(realSegs(this.fs, [...parentSegs, pattern]))}`);
        continue;
      }
      for (const f of list) {
        if ((f as FileNode).r && !flags.has("f")) {
          ln(`${showPath(realSegs(this.fs, [...parentSegs, f.n]))}`);
          ln(MSG.accessDenied);
          continue;
        }
        if ((f as FileNode).s && parentSegs[0]?.toLowerCase() === "windows") {
          ln(`${showPath(realSegs(this.fs, [...parentSegs, f.n]))}`);
          ln(MSG.accessDenied);
          continue;
        }
        delete parent.k[f.n.toLowerCase()];
      }
      parent.m = Date.now();
      this.dirty = true;
    }
    return 0;
  }

  /* ─────────────── SET ─────────────── */

  private async set(rest: string, ctx: Ctx): Promise<number> {
    const ln = (s = "") => ctx.out.write(s + "\n");
    const t = rest.trim();
    if (/^\/a\b/i.test(t)) {
      const expr = t.replace(/^\/a\s*/i, "");
      try {
        const v = evalArith(
          expr,
          (n) => Number.parseInt(this.getEnv(n) ?? "0", 10) || 0,
          (n, v) => this.setEnv(n, String(v))
        );
        if (!ctx.batch) ctx.out.write(String(v)); // en mode interactif, SET /A affiche le résultat
        return 0;
      } catch (e) {
        ln((e as Error).message === "div0" ? "Division par zéro tentée." : "Opérande manquant.");
        return 1073750993;
      }
    }
    if (/^\/p\b/i.test(t)) {
      const m = /^\/p\s+"?([^=]+)=(.*?)"?$/i.exec(t);
      if (!m) {
        ln(MSG.syntax);
        return 1;
      }
      ctx.out.write(m[2]);
      const v = await ctx.io.readLine();
      if (v === null) return 1;
      this.setEnv(m[1].trim(), v);
      return 0;
    }
    const unq = t.replace(/^"(.*)"$/, "$1");
    const eq = unq.indexOf("=");
    if (eq < 0) {
      const prefix = unq.toUpperCase();
      const list = Object.entries(this.env)
        .filter(([k]) => k.startsWith(prefix))
        .map(([, v]) => v)
        .sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
      if (!list.length) {
        ln(`La variable d’environnement ${unq} n’est pas définie`);
        return 1;
      }
      list.forEach((v) => ln(v));
      return 0;
    }
    const name = unq.slice(0, eq);
    if (!name.trim()) {
      ln(MSG.syntax);
      return 1;
    }
    this.setEnv(name, unq.slice(eq + 1));
    return 0;
  }

  /* ─────────────── FIND / FINDSTR ─────────────── */

  private find(name: string, rest: string, ctx: Ctx): number {
    const ln = (s = "") => ctx.out.write(s + "\n");
    const toks = tokenize(rest.replace(/"([^"]*)"/, (_, s: string) => `"${s.replace(/ /g, "\u0000")}"`)).map((x) => x.replace(/\u0000/g, " "));
    const flags = new Set(toks.filter((x) => /^\/[a-z]+$/i.test(x)).map((x) => x.slice(1).toLowerCase()));
    const rest2 = toks.filter((x) => !/^\/[a-z]+$/i.test(x));
    const needle = rest2[0];
    if (needle === undefined) {
      ln(name === "find" ? "FIND : format de paramètre incorrect" : "FINDSTR : arguments erronés");
      return 2;
    }
    const files = rest2.slice(1);
    const ci = flags.has("i");
    const test = (l: string) => {
      if (name === "findstr" && flags.has("r")) {
        try {
          return new RegExp(needle, ci ? "i" : "").test(l);
        } catch {
          return false;
        }
      }
      if (name === "findstr" && !flags.has("c")) return needle.split(" ").some((w) => (ci ? l.toLowerCase().includes(w.toLowerCase()) : l.includes(w)));
      return ci ? l.toLowerCase().includes(needle.toLowerCase()) : l.includes(needle);
    };
    const run = (text: string, label: string | null) => {
      const lines = text.split("\n");
      if (lines[lines.length - 1] === "") lines.pop();
      const hits = lines.map((l, i) => ({ l, i })).filter((x) => (flags.has("v") ? !test(x.l) : test(x.l)));
      if (name === "find" && label !== null) ln(`\n---------- ${label.toUpperCase()}${flags.has("c") ? `: ${hits.length}` : ""}`);
      else if (name === "find" && flags.has("c")) ln(String(hits.length));
      if (!flags.has("c") || name === "findstr") for (const h of hits) ln(`${label && name === "findstr" && files.length > 1 ? label + ":" : ""}${flags.has("n") ? `${name === "find" ? "[" : ""}${h.i + 1}${name === "find" ? "]" : ":"}` : ""}${h.l}`);
      return hits.length;
    };
    let found = 0;
    if (!files.length) {
      found = run(ctx.stdin ?? "", null);
    } else {
      for (const f of files) {
        const text = this.readFile(f);
        if (text === null) {
          ln(name === "find" ? `Fichier introuvable - ${f.toUpperCase()}` : `FINDSTR : impossible d’ouvrir ${f}`);
          continue;
        }
        found += run(text, f);
      }
    }
    return found ? 0 : 1;
  }

  /* ─────────────── IF / FOR ─────────────── */

  private async ifCmd(rest: string, ctx: Ctx): Promise<number> {
    let s = rest.trim();
    let ci = false;
    let not = false;
    if (/^\/i\s+/i.test(s)) {
      ci = true;
      s = s.replace(/^\/i\s+/i, "");
    }
    if (/^not\s+/i.test(s)) {
      not = true;
      s = s.replace(/^not\s+/i, "");
    }
    let cond = false;
    let cmd = "";
    let m: RegExpExecArray | null;
    if ((m = /^exist\s+("[^"]+"|\S+)\s+(.*)$/i.exec(s))) {
      const r = parsePath(m[1], this.cwd);
      if (!("error" in r)) {
        const last = r.segs[r.segs.length - 1] ?? "";
        if (hasWildcard(last)) {
          const p = getNode(this.fs, r.segs.slice(0, -1));
          cond = !!p && p.t === "d" && Object.values(p.k).some((n) => wildcard(last).test(n.n));
        } else cond = !!getNode(this.fs, r.segs);
      }
      cmd = m[2];
    } else if ((m = /^errorlevel\s+(\d+)\s+(.*)$/i.exec(s))) {
      cond = this.errorlevel >= Number(m[1]);
      cmd = m[2];
    } else if ((m = /^defined\s+(\S+)\s+(.*)$/i.exec(s))) {
      cond = this.getEnv(m[1]) !== undefined;
      cmd = m[2];
    } else if ((m = /^("[^"]*"|[^\s=]+)\s*(==|EQU|NEQ|LSS|LEQ|GTR|GEQ)\s*("[^"]*"|\S+)\s+(.*)$/i.exec(s))) {
      const a = m[1].replace(/^"(.*)"$/, "$1");
      const b = m[3].replace(/^"(.*)"$/, "$1");
      const op = m[2].toUpperCase();
      const na = Number(a);
      const nb = Number(b);
      const num = !Number.isNaN(na) && !Number.isNaN(nb) && a !== "" && b !== "";
      const cmp = num ? na - nb : (ci ? a.toLowerCase() : a).localeCompare(ci ? b.toLowerCase() : b);
      cond = op === "==" || op === "EQU" ? (ci ? a.toLowerCase() === b.toLowerCase() : a === b) : op === "NEQ" ? cmp !== 0 : op === "LSS" ? cmp < 0 : op === "LEQ" ? cmp <= 0 : op === "GTR" ? cmp > 0 : cmp >= 0;
      cmd = m[4];
    } else {
      ctx.out.write(MSG.syntax + "\n");
      return 1;
    }
    if (not) cond = !cond;
    // ( … ) else ( … )
    const elseM = /^\((.*)\)\s+else\s+\((.*)\)$/is.exec(cmd.trim()) || /^(.*?)\s+else\s+(.*)$/i.exec(cmd.trim());
    let thenPart = cmd;
    let elsePart: string | null = null;
    if (elseM) {
      thenPart = elseM[1];
      elsePart = elseM[2];
    }
    const pick = cond ? thenPart : elsePart;
    if (!pick) return 0;
    return this.execBlock(pick.trim().replace(/^\((.*)\)$/s, "$1"), ctx);
  }

  private async execBlock(block: string, ctx: Ctx) {
    let code = 0;
    for (const l of block.split(/\n/)) {
      if (l.trim()) code = await this.exec(l, ctx);
    }
    return code;
  }

  private async forCmd(rest: string, ctx: Ctx): Promise<number> {
    const m = /^(\/[lrd]\s+)?(%%?[a-zA-Z])\s+in\s*\((.*?)\)\s*do\s+(.*)$/is.exec(rest.trim());
    if (!m) {
      ctx.out.write(`${rest.trim().split(/\s+/)[0] ?? ""} était inattendu.\n`);
      return 1;
    }
    const mode = m[1]?.trim().toLowerCase();
    const v = m[2];
    const body = m[4].replace(/^\((.*)\)$/s, "$1");
    let items: string[] = [];
    if (mode === "/l") {
      const [a, step, b] = m[3].split(/[,\s]+/).map(Number);
      if (step === 0 || [a, step, b].some((x) => Number.isNaN(x))) return 0;
      for (let i = a; step > 0 ? i <= b : i >= b; i += step) {
        items.push(String(i));
        if (items.length > 10000) break;
      }
    } else {
      for (const it of tokenize(m[3].replace(/[,;]/g, " "))) {
        if (hasWildcard(it)) {
          const r = parsePath(it, this.cwd);
          if ("error" in r) continue;
          const last = r.segs[r.segs.length - 1];
          const p = getNode(this.fs, r.segs.slice(0, -1));
          if (p?.t === "d")
            for (const n of Object.values(p.k).sort((x, y) => x.n.localeCompare(y.n)))
              if ((mode === "/d" ? n.t === "d" : n.t === "f") && wildcard(last).test(n.n)) items.push(it.includes("\\") ? showPath(realSegs(this.fs, [...r.segs.slice(0, -1), n.n])) : n.n);
        } else items.push(it);
      }
    }
    let code = 0;
    const varRe = new RegExp(v.replace(/%/g, "%"), "g");
    for (const item of items) {
      if (ctx.io.cancelled()) break;
      const cmd = body.replace(varRe, item);
      if (this.echoOn && !ctx.batch) ctx.out.write(`\n${this.prompt()}${cmd}\n`);
      code = await this.exec(cmd, ctx);
    }
    return code;
  }

  /* ─────────────── Scripts .bat ─────────────── */

  private async runBatch(node: FileNode, path: string, argStr: string, ctx: Ctx): Promise<number> {
    const b: BatchCtx = { args: [path, ...tokenize(argStr)], lines: node.c.replace(/\r/g, "").split("\n"), pc: 0, exit: false, exitCode: null };
    const echoBefore = this.echoOn;
    const code = await this.loopBatch(b, ctx);
    this.echoOn = echoBefore;
    return code;
  }

  private async loopBatch(b: BatchCtx, ctx0: Ctx): Promise<number> {
    const ctx: Ctx = { ...ctx0, batch: b };
    let steps = 0;
    let code = 0;
    while (b.pc < b.lines.length && !b.exit) {
      if (ctx.io.cancelled()) {
        ctx.out.write("^C\nTerminer le programme de commandes (O/N) ? ");
        ctx.io.resetCancel();
        const ans = await ctx.io.readLine();
        if (ans === null || /^o/i.test(ans.trim())) return 1;
      }
      if (++steps > 20000) {
        ctx.out.write("\n[Simulateur] Script interrompu : trop d’instructions (boucle infinie ?).\n");
        return 1;
      }
      let raw = b.lines[b.pc++];
      // Bloc multi-lignes ( … )
      let depth = (raw.match(/\(/g) || []).length - (raw.match(/\)/g) || []).length;
      while (depth > 0 && b.pc < b.lines.length) {
        const nx = b.lines[b.pc++];
        raw += "\n" + nx;
        depth += (nx.match(/\(/g) || []).length - (nx.match(/\)/g) || []).length;
      }
      const t = raw.trim();
      if (!t || t.startsWith(":")) continue;
      const silent = t.startsWith("@");
      if (this.echoOn && !silent && !/^rem\b/i.test(t)) ctx.out.write(`\n${this.prompt()}${t}\n`);
      code = await this.exec(silent ? t.slice(1) : t, ctx);
      // Petite pause pour garder l'interface fluide dans les boucles
      if (steps % 200 === 0) await sleep(0);
    }
    if (this.echoOn) ctx.out.write("\n");
    return b.exitCode ?? code;
  }

  /* ─────────────── Réseau ─────────────── */

  private ipconfig(flags: Set<string>, ctx: Ctx): number {
    const ln = (s = "") => ctx.out.write(s + "\n");
    const all = flags.has("all");
    if (flags.has("release") || flags.has("renew") || flags.has("flushdns")) {
      ln();
      ln("Configuration IP de Windows");
      ln();
      if (flags.has("flushdns")) ln("Cache de résolution DNS vidé.");
      else ln("L’opération demandée nécessite une élévation (Exécuter en tant qu’administrateur).");
      return flags.has("flushdns") ? 0 : 1;
    }
    ln();
    ln("Configuration IP de Windows");
    ln();
    if (all) {
      ln(`   Nom de l’hôte . . . . . . . . . . : ${HOST}`);
      ln("   Suffixe DNS principal . . . . . . :");
      ln("   Type de noeud. . . . . . . . . .  : Hybride");
      ln("   Routage IP activé . . . . . . . . : Non");
      ln("   Proxy WINS activé . . . . . . . . : Non");
      ln("   Liste de recherche du suffixe DNS.: home");
      ln();
    }
    ln("Carte Ethernet Ethernet :");
    ln();
    ln("   Suffixe DNS propre à la connexion. . . : home");
    if (all) {
      ln("   Description. . . . . . . . . . . . . . : Intel(R) Ethernet Connection I219-V");
      ln("   Adresse physique . . . . . . . . . . . : 3C-52-82-4A-1F-9B");
      ln("   DHCP activé. . . . . . . . . . . . . . : Oui");
      ln("   Configuration automatique activée. . . : Oui");
    }
    ln("   Adresse IPv6 de liaison locale. . . . .: fe80::8d4c:2b1a:9f3e:12a4%12");
    ln(`   Adresse IPv4. . . . . . . . . . . . . .: ${LOCAL_IP}${all ? "(préféré)" : ""}`);
    ln("   Masque de sous-réseau. . . . . . . . . : 255.255.255.0");
    if (all) {
      const d = new Date(Date.now() - 3 * 3600_000);
      const e = new Date(Date.now() + 21 * 3600_000);
      ln(`   Bail obtenu. . . . . . . . . . . . . . : ${fmtDate(d.getTime())} ${fmtTime(d.getTime())}:12`);
      ln(`   Bail expirant. . . . . . . . . . . . . : ${fmtDate(e.getTime())} ${fmtTime(e.getTime())}:12`);
    }
    ln(`   Passerelle par défaut. . . . . . . . . : ${GATEWAY}`);
    if (all) {
      ln(`   Serveur DHCP . . . . . . . . . . . . . : ${GATEWAY}`);
      ln(`   Serveurs DNS. . .  . . . . . . . . . . : ${GATEWAY}`);
      ln("                                       8.8.8.8");
      ln("   NetBIOS sur Tcpip. . . . . . . . . . . : Activé");
    }
    ln();
    ln("Carte réseau sans fil Wi-Fi :");
    ln();
    ln("   Statut du média. . . . . . . . . . . . : Média déconnecté");
    ln("   Suffixe DNS propre à la connexion. . . :");
    return 0;
  }

  private async ping(toks: string[], ctx: Ctx): Promise<number> {
    const ln = (s = "") => ctx.out.write(s + "\n");
    let count = 4;
    let forever = false;
    let host: string | null = null;
    let sizeB = 32;
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i].toLowerCase();
      if (t === "-t" || t === "/t") forever = true;
      else if (t === "-n" || t === "/n") count = Math.max(1, Math.min(1000, Number(toks[++i]) || 4));
      else if (t === "-l" || t === "/l") sizeB = Math.max(0, Math.min(65500, Number(toks[++i]) || 32));
      else if (t.startsWith("-") || t.startsWith("/")) continue;
      else host = toks[i];
    }
    if (!host) {
      ln(USAGE.ping);
      return 1;
    }
    const ip = resolveHost(host);
    if (!ip) {
      ln(`La requête Ping n’a pas pu trouver l’hôte ${host}. Vérifiez le nom et essayez à nouveau.`);
      return 1;
    }
    const local = ip.startsWith("127.") || ip === LOCAL_IP;
    const unreachable = /^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(ip);
    const isName = !/^\d/.test(host);
    ln();
    ln(`Envoi d’une requête 'Ping'  ${isName ? `${host} [${ip}]` : ip} avec ${sizeB} octets de données :`);
    const times: number[] = [];
    let sent = 0;
    const base = local ? 0 : 12 + (hashCode(ip) % 60);
    while ((forever || sent < count) && !ctx.io.cancelled()) {
      sent++;
      await sleep(sent === 1 ? 300 : 1000);
      if (ctx.io.cancelled()) {
        sent--;
        break;
      }
      if (unreachable) {
        ln("Délai d’attente de la demande dépassé.");
        continue;
      }
      const tms = local ? 0 : Math.max(1, base + Math.round((Math.random() - 0.4) * 8));
      times.push(tms);
      ln(`Réponse de ${ip} : octets=${sizeB} temps${local ? "<1ms" : `=${tms} ms`} TTL=${local ? 128 : 117 - (hashCode(ip) % 10)}`);
    }
    const lost = sent - times.length;
    ln();
    ln(`Statistiques Ping pour ${ip}:`);
    ln(`    Paquets : envoyés = ${sent}, reçus = ${times.length}, perdus = ${lost} (perte ${sent ? Math.round((lost / sent) * 100) : 0}%),`);
    if (times.length) {
      ln("Durée approximative des boucles en millisecondes :");
      ln(`    Minimum = ${Math.min(...times)}ms, Maximum = ${Math.max(...times)}ms, Moyenne = ${Math.round(times.reduce((a, b) => a + b, 0) / times.length)}ms`);
    }
    if (ctx.io.cancelled()) ln("Ctrl+C\n^C");
    return times.length ? 0 : 1;
  }

  private async tracert(args: string[], ctx: Ctx): Promise<number> {
    const ln = (s = "") => ctx.out.write(s + "\n");
    const host = args.find((a) => !a.startsWith("-") && !a.startsWith("/"));
    if (!host) {
      ln("Utilisation : tracert [-d] [-h saut_maximum] nom_cible");
      return 1;
    }
    const ip = resolveHost(host);
    if (!ip) {
      ln(`Impossible de résoudre le nom système ${host}.`);
      return 1;
    }
    ln();
    ln(`Détermination de l’itinéraire vers ${/^\d/.test(host) ? ip : `${host} [${ip}]`}`);
    ln("avec un maximum de 30 sauts :");
    ln();
    const h = hashCode(ip);
    const hops = [GATEWAY, `10.${h % 200}.0.1`, `41.${(h >> 4) % 250}.${(h >> 8) % 250}.1`, `196.${(h >> 6) % 250}.12.${(h >> 3) % 250}`, `72.14.${(h >> 5) % 250}.${(h >> 9) % 250}`, ip];
    const n = ip.startsWith("127.") ? 1 : hops.length;
    for (let i = 0; i < n; i++) {
      if (ctx.io.cancelled()) {
        ln("^C");
        return 1;
      }
      await sleep(700);
      const ms = () => `${Math.max(1, 2 + i * 9 + Math.round(Math.random() * 6))} ms`.padStart(6);
      const addr = ip.startsWith("127.") ? ip : hops[i];
      ln(`${String(i + 1).padStart(3)}  ${ms()}  ${ms()}  ${ms()}  ${i === n - 1 && /^\D/.test(host) ? `${host} [${addr}]` : addr}`);
    }
    ln();
    ln("Itinéraire déterminé.");
    return 0;
  }

  /* ─────────────── Complétion (Tab) ─────────────── */

  completions(line: string): string[] {
    // Dernier argument (en tenant compte d'un guillemet ouvert)
    let start = line.length;
    let q = false;
    for (let i = 0; i < line.length; i++) if (line[i] === '"') q = !q;
    if (q) start = line.lastIndexOf('"');
    else {
      const sp = line.lastIndexOf(" ");
      start = sp + 1;
    }
    const before = line.slice(0, start).replace(/"$/, "");
    const partial = line.slice(start).replace(/^"/, "");
    const slash = Math.max(partial.lastIndexOf("\\"), partial.lastIndexOf("/"));
    const dirPart = slash >= 0 ? partial.slice(0, slash + 1) : "";
    const namePart = slash >= 0 ? partial.slice(slash + 1) : partial;
    const r = parsePath(dirPart || ".", this.cwd);
    if ("error" in r) return [];
    const d = getNode(this.fs, r.segs);
    if (!d || d.t !== "d") return [];
    const onlyDirs = /^\s*(cd|chdir|rd|rmdir|pushd)\s/i.test(before);
    return Object.values(d.k)
      .filter((n) => !n.h && n.n.toLowerCase().startsWith(namePart.toLowerCase()) && (!onlyDirs || n.t === "d"))
      .sort((a, b) => a.n.localeCompare(b.n, "fr", { sensitivity: "base" }))
      .map((n) => {
        const full = dirPart + n.n;
        return before + (/\s/.test(full) ? `"${full}"` : full);
      });
  }
}

/** Couleurs de la console (COLOR XY). */
export const CONSOLE_COLORS = ["#0C0C0C", "#0037DA", "#13A10E", "#3A96DD", "#C50F1F", "#881798", "#C19C00", "#CCCCCC", "#767676", "#3B78FF", "#16C60C", "#61D6D6", "#E74856", "#B4009E", "#F9F1A5", "#F2F2F2"];
export const DISK = DISK_SIZE;
