/**
 * Système de fichiers virtuel de l'invite de commandes (lecteur C: uniquement).
 * Structure compacte pour la sauvegarde : t = type, n = nom (casse d'origine),
 * k = enfants (clé en minuscules), c = contenu, m = date de modification,
 * h = caché, r = lecture seule, s = taille fixe (binaires simulés).
 */
export type FileNode = { t: "f"; n: string; c: string; m: number; h?: boolean; r?: boolean; s?: number };
export type DirNode = { t: "d"; n: string; k: Record<string, Node>; m: number; h?: boolean; r?: boolean };
export type Node = FileNode | DirNode;

export const SERIAL = "7A3C-91F2";
export const DISK_SIZE = 255_380_910_080;
export const BASE_FREE = 48_213_696_512;

const now = () => Date.now();
const dir = (n: string, children: Node[] = [], extra: Partial<DirNode> = {}): DirNode => ({
  t: "d",
  n,
  m: now(),
  k: Object.fromEntries(children.map((c) => [c.n.toLowerCase(), c])),
  ...extra,
});
const file = (n: string, c = "", extra: Partial<FileNode> = {}): FileNode => ({ t: "f", n, c, m: now(), ...extra });
const bin = (n: string, size: number) => file(n, "", { s: size });

export function defaultFs(username: string): DirNode {
  const welcome = [
    `Bienvenue ${username} !`,
    "",
    "Ceci est une invite de commandes Windows simulée.",
    "Rien de ce que vous faites ici ne peut abîmer l'ordinateur.",
    "",
    "Commandes à essayer :",
    "  dir              liste le contenu du dossier",
    "  cd Documents     entre dans un dossier",
    "  cd ..            remonte d'un niveau",
    "  md Projet        crée un dossier",
    "  echo Bonjour > note.txt   crée un fichier",
    "  type note.txt    affiche un fichier",
    "  tree /f          arborescence",
    "  ipconfig         configuration réseau",
    "  ping google.com  teste une connexion",
    "  help             liste de toutes les commandes",
    "",
  ].join("\n");
  const hosts = [
    "# Copyright (c) 1993-2009 Microsoft Corp.",
    "#",
    "# This is a sample HOSTS file used by Microsoft TCP/IP for Windows.",
    "#",
    "# localhost name resolution is handled within DNS itself.",
    "#\t127.0.0.1       localhost",
    "#\t::1             localhost",
    "",
  ].join("\n");
  return dir("", [
    dir("PerfLogs"),
    dir("Program Files", [
      dir("Common Files"),
      dir("Internet Explorer", [bin("iexplore.exe", 830_976)]),
      dir("Windows Defender", [bin("MpCmdRun.exe", 1_024_512)]),
      dir("Windows NT", [dir("Accessories", [bin("wordpad.exe", 4_247_040)])]),
    ]),
    dir("Program Files (x86)", [dir("Common Files"), dir("Microsoft")]),
    dir("ProgramData", [], { h: true }),
    dir("Users", [
      dir("Public", [dir("Documents"), dir("Downloads"), dir("Music"), dir("Pictures"), dir("Videos")]),
      dir(username, [
        dir("3D Objects"),
        dir("Contacts"),
        dir("Desktop"),
        dir("Documents", [file("Bienvenue.txt", welcome)]),
        dir("Downloads"),
        dir("Favorites"),
        dir("Links"),
        dir("Music"),
        dir("OneDrive"),
        dir("Pictures"),
        dir("Saved Games"),
        dir("Searches"),
        dir("Videos"),
        dir("AppData", [dir("Local", [dir("Temp")]), dir("Roaming")], { h: true }),
      ]),
    ]),
    dir("Windows", [
      dir("System32", [
        bin("calc.exe", 27_648),
        bin("cmd.exe", 289_792),
        bin("ipconfig.exe", 35_840),
        bin("mspaint.exe", 989_696),
        bin("notepad.exe", 201_216),
        bin("ping.exe", 21_504),
        bin("tasklist.exe", 96_768),
        bin("tracert.exe", 15_360),
        bin("whoami.exe", 74_240),
        dir("drivers", [dir("etc", [file("hosts", hosts), file("networks", "loopback                 127\n")])]),
      ]),
      dir("Temp"),
      bin("explorer.exe", 4_652_544),
      bin("notepad.exe", 201_216),
    ]),
  ]);
}

/* ─────────────── Chemins ─────────────── */

export const INVALID_NAME = /[<>:"/\\|?*]/;

/** Découpe un chemin Windows en segments, relatif à `cwd`. null = lecteur invalide. */
export function parsePath(raw: string, cwd: string[]): { segs: string[] } | { error: "drive" } {
  let p = raw.trim().replace(/^"(.*)"$/, "$1").replace(/\//g, "\\");
  let base = cwd;
  const drive = /^([a-zA-Z]):/.exec(p);
  if (drive) {
    if (drive[1].toUpperCase() !== "C") return { error: "drive" };
    p = p.slice(2); // « C:dossier » reste relatif au dossier courant du lecteur
  }
  const segs = p.startsWith("\\") ? [] : [...base];
  for (const part of p.split("\\")) {
    const s = part === "." || part === ".." ? part : part.replace(/[ .]+$/, ""); // Windows ignore les points/espaces finaux
    if (!s || s === ".") continue;
    if (s === "..") segs.pop();
    else segs.push(s);
  }
  return { segs };
}

export function getNode(root: DirNode, segs: string[]): Node | null {
  let n: Node = root;
  for (const s of segs) {
    if (n.t !== "d") return null;
    const next: Node | undefined = n.k[s.toLowerCase()];
    if (!next) return null;
    n = next;
  }
  return n;
}

/** Segments avec la casse réelle (pour l'affichage). */
export function realSegs(root: DirNode, segs: string[]) {
  const out: string[] = [];
  let n: Node = root;
  for (const s of segs) {
    if (n.t !== "d") break;
    const next: Node | undefined = n.k[s.toLowerCase()];
    if (!next) {
      out.push(s);
      continue;
    }
    out.push(next.n);
    n = next;
  }
  return out;
}

export const showPath = (segs: string[]) => "C:\\" + segs.join("\\");

export function wildcard(pattern: string) {
  if (pattern === "*.*" || pattern === "*") return /^.*$/;
  const re = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp(`^${re}$`, "i");
}
export const hasWildcard = (s: string) => /[*?]/.test(s);

export function size(n: Node): number {
  if (n.t === "f") return n.s ?? new TextEncoder().encode(n.c.replace(/\n/g, "\r\n")).length;
  return Object.values(n.k).reduce((a, c) => a + size(c), 0);
}

export function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x));
}
