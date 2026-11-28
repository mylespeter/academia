"use client";

import {
  useEffect, useRef, useState,
  type CSSProperties, type FormEvent, type KeyboardEvent, type PointerEvent, type ReactNode,
} from "react";

/* ══════════════ Modèle ══════════════ */
type Item = {
  id: number; name: string; dir: boolean; parent: number | null;
  children: number[]; content: string; open: boolean;
};
type FS = {
  items: Record<number, Item>; next: number; drives: number[];
  cwd: number; here: Record<number, number>; sel: number; note: string;
};
type Line = { text: string; kind: "in" | "out" | "err" | "ok" };
type Result = { fs: FS; out: string[]; name: string; error?: string; ask?: string; doomed?: number[]; clear?: boolean };

class CmdError extends Error {}
class NeedConfirm extends Error {
  constructor(public question: string, public doomed: number[] = []) { super(question); }
}

type Spec = string | [string, Spec[]];
const SEED: [string, Spec[]][] = [
  ["C:", [
    ["Users", [["Peter", [
      ["Documents", ["cv.pdf", "notes.txt"]],
      ["Downloads", [["temp", ["a.tmp", "b.tmp"]], "photo.jpg", "setup.exe"]],
      ["Pictures", ["logo.png"]],
    ]]]],
    ["Windows", [["System32", ["cmd.exe", "notepad.exe"]]]],
  ]],
  ["D:", [["Backup", ["archive.zip"]]]],
];

const get = (fs: FS, id: number) => fs.items[id];
const kids = (fs: FS, id: number) => get(fs, id).children.map((c) => get(fs, c));
const kid = (fs: FS, id: number, name: string) => kids(fs, id).find((c) => c.name.toLowerCase() === name.toLowerCase());
function chain(fs: FS, id: number): number[] {
  const list: number[] = [];
  for (let n: number | null = id; n !== null; n = get(fs, n).parent) list.unshift(n);
  return list;
}
const pathOf = (fs: FS, id: number) => {
  const parts = chain(fs, id).map((i) => get(fs, i).name);
  return parts.length === 1 ? parts[0] + "\\" : parts.join("\\");
};
const walk = (fs: FS, id: number): number[] => [id, ...get(fs, id).children.flatMap((c) => walk(fs, c))];
const inside = (fs: FS, id: number, ancestor: number) => chain(fs, id).includes(ancestor);
const driveOf = (fs: FS, id: number) => chain(fs, id)[0];

function add(fs: FS, parent: number | null, name: string, dir: boolean, content = ""): number {
  const id = fs.next++;
  fs.items[id] = { id, name, dir, parent, children: [], content, open: true };
  if (parent !== null) attach(fs, id, parent);
  return id;
}
function attach(fs: FS, id: number, parent: number) {
  const p = get(fs, parent);
  get(fs, id).parent = parent;
  p.children = [...p.children, id].sort((a, b) => {
    const x = get(fs, a), y = get(fs, b);
    return Number(y.dir) - Number(x.dir) || x.name.localeCompare(y.name);
  });
}
function detach(fs: FS, id: number) {
  const p = get(fs, get(fs, id).parent as number);
  p.children = p.children.filter((c) => c !== id);
}
function destroy(fs: FS, id: number) {
  const all = walk(fs, id);
  const parent = get(fs, id).parent as number;
  detach(fs, id);
  for (const drive of fs.drives) if (all.includes(fs.here[drive])) fs.here[drive] = parent;
  if (all.includes(fs.sel)) fs.sel = fs.cwd;
  all.forEach((i) => delete fs.items[i]);
}
function reveal(fs: FS, id: number) {
  chain(fs, id).slice(0, -1).forEach((i) => (get(fs, i).open = true));
}
function copyInto(fs: FS, source: number, parent: number, name: string): number {
  const s = get(fs, source);
  const childIds = [...s.children];
  const id = add(fs, parent, name, s.dir, s.content);
  childIds.forEach((c) => copyInto(fs, c, id, get(fs, c).name));
  return id;
}

function createFS(): FS {
  const fs: FS = { items: {}, next: 1, drives: [], cwd: 0, here: {}, sel: 0, note: "" };
  const build = (spec: Spec, parent: number) => {
    if (typeof spec === "string") add(fs, parent, spec, false, spec === "notes.txt" ? "Apprendre l'arborescence" : `(contenu de ${spec})`);
    else {
      const id = add(fs, parent, spec[0], true);
      spec[1].forEach((s) => build(s, id));
    }
  };
  for (const [letter, content] of SEED) {
    const id = add(fs, null, letter, true);
    fs.drives.push(id);
    fs.here[id] = id;
    content.forEach((s) => build(s, id));
  }
  const peter = resolve(fs, "C:\\Users\\Peter") as number;
  fs.cwd = fs.sel = fs.here[fs.drives[0]] = peter;
  get(fs, resolve(fs, "C:\\Windows") as number).open = false;
  get(fs, resolve(fs, "C:\\Users\\Peter\\Downloads\\temp") as number).open = false;
  fs.note = "Sous Windows, chaque lecteur (C:, D:) est la racine de son propre arbre. Vous êtes dans C:\\Users\\Peter. Double-cliquez sur un dossier pour y entrer.";
  return fs;
}

/* ══════════════ Chemins ══════════════ */
function resolve(fs: FS, raw: string): number | undefined {
  if (!raw) return undefined;
  let s = raw.replace(/\//g, "\\");
  let at: number;
  const letter = /^[a-z]:/i.exec(s)?.[0];
  if (letter) {
    const drive = fs.drives.find((d) => get(fs, d).name.toLowerCase() === letter.toLowerCase());
    if (drive === undefined) return undefined;
    s = s.slice(2);
    at = s.startsWith("\\") ? drive : fs.here[drive];
  } else at = s.startsWith("\\") ? driveOf(fs, fs.cwd) : fs.cwd;
  for (const part of s.split("\\")) {
    if (part === "" || part === ".") continue;
    if (!get(fs, at).dir) return undefined;
    if (part === "..") at = get(fs, at).parent ?? at;
    else {
      const next = kid(fs, at, part);
      if (!next) return undefined;
      at = next.id;
    }
  }
  return raw.endsWith("\\") && !get(fs, at).dir ? undefined : at;
}
function need(fs: FS, p: string): number {
  const id = resolve(fs, p);
  if (id === undefined) throw new CmdError(`Le fichier ou le chemin spécifié est introuvable : ${p}`);
  return id;
}
function split(p: string): [string, string] {
  const s = p.replace(/\//g, "\\").replace(/(?<=[^\\:])\\+$/, "");
  const cut = Math.max(s.lastIndexOf("\\"), s.indexOf(":"));
  return cut < 0 ? [".", s] : [s.slice(0, cut + 1), s.slice(cut + 1)];
}
const isMask = (p: string) => /[*?]/.test(p);
function mask(pattern: string) {
  if (pattern === "*.*") return /^.*$/;
  const body = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp(`^${body}$`, "i");
}
function expand(fs: FS, p: string): number[] {
  if (!isMask(p)) return [need(fs, p)];
  const [base, name] = split(p);
  const found = kids(fs, need(fs, base)).filter((c) => mask(name).test(c.name)).map((c) => c.id);
  if (!found.length) throw new CmdError(`Impossible de trouver ${p}`);
  return found;
}
function checkName(name: string) {
  if (!name || name === "." || name === ".." || /[\\/:*?"<>|]/.test(name) || name.length > 40)
    throw new CmdError(`Nom invalide : « ${name} ». Caractères interdits : \\ / : * ? " < > |`);
}
function parentAndName(fs: FS, p: string): [number, string] {
  const [base, name] = split(p);
  const dir = resolve(fs, base);
  if (dir === undefined || !get(fs, dir).dir) throw new CmdError(`Le dossier parent est introuvable : ${p}`);
  checkName(name);
  return [dir, name];
}
function relative(fs: FS, from: number, to: number) {
  const a = chain(fs, from), b = chain(fs, to);
  if (a[0] !== b[0]) return pathOf(fs, to);
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return [...a.slice(i).map(() => ".."), ...b.slice(i).map((n) => get(fs, n).name)].join("\\") || ".";
}
const quote = (s: string) => (/[\s&]/.test(s) ? `"${s}"` : s);

/* ══════════════ Commandes Windows ══════════════ */
const HELP = `Se repérer     cd   dir [/s] [/b]   tree [/f]
Se déplacer    cd <chemin>   cd ..   cd \\   D:   cd /d D:\\Backup
Créer          mkdir | md <dossier>   echo texte > fichier   type nul > fichier
Lire           type <fichier>
Copier         copy <source> <destination>   xcopy <dossier> <destination> /e /i
Modifier       move <source> <destination>   ren <chemin> <nouveau nom>
Supprimer      del | erase <fichier>   rmdir | rd [/s] [/q] <dossier>
Écran          cls   help
Astuces        * et ? filtrent les noms (del *.tmp), Tab complète, flèches = historique`;

function treeText(fs: FS, id: number, files: boolean, prefix = ""): string[] {
  const list = kids(fs, id).filter((c) => files || c.dir);
  return list.flatMap((c, i) => {
    const last = i === list.length - 1;
    return [prefix + (last ? "└───" : "├───") + c.name, ...(c.dir ? treeText(fs, c.id, files, prefix + (last ? "    " : "│   ")) : [])];
  });
}

function execute(current: FS, line: string, confirmed = false): Result {
  const fs = structuredClone(current);
  const out: string[] = [];
  const head = /^\s*([a-z]:(?=\s*$)|[a-z]+)(.*)$/i.exec(line);
  let name = head?.[1].toLowerCase() ?? line.trim();
  const tokens = (head?.[2].match(/>>|>|\/[a-z?](?=\s|\/|$)|(?:"[^"]*"|[^\s>"/]|\/(?![a-z?](?:\s|\/|$)))+/gi) ?? []).map((t) => t.replace(/"/g, ""));
  const flags = new Set(tokens.filter((t) => /^\/[a-z?]$/i.test(t)).map((t) => t.slice(1).toLowerCase()));
  const args = tokens.filter((t) => !/^\/[a-z?]$/i.test(t));
  const aliases: Record<string, string> = { chdir: "cd", md: "mkdir", rd: "rmdir", erase: "del", rename: "ren" };
  name = aliases[name] ?? name;
  const count = (n: number) => {
    if (args.length < n) throw new CmdError("La syntaxe de la commande n'est pas correcte. Tapez help.");
  };
  const busyDir = (id: number) => {
    if (inside(fs, fs.cwd, id)) throw new CmdError("Impossible : ce dossier est en cours d'utilisation. Sortez-en d'abord avec cd ..");
  };
  const goTo = (id: number) => {
    fs.cwd = fs.here[driveOf(fs, id)] = fs.sel = id;
    reveal(fs, id);
    get(fs, id).open = true;
  };
  const replace = (old: Item) => {
    if (old.dir) throw new CmdError(`${old.name} existe déjà et c'est un dossier`);
    if (!confirmed && !flags.has("y")) throw new NeedConfirm(`Remplacer ${pathOf(fs, old.id)} ? (O/N)`, [old.id]);
    destroy(fs, old.id);
  };
  const select = (id: number) => { reveal(fs, id); fs.sel = id; };
  const write = (target: string, text: string, append: boolean) => {
    let id = resolve(fs, target);
    if (id === undefined) {
      const [dir, n] = parentAndName(fs, target);
      id = add(fs, dir, n, false);
    }
    const f = get(fs, id);
    if (f.dir) throw new CmdError("Accès refusé : la cible est un dossier");
    f.content = append && f.content ? `${f.content}\n${text}` : text;
    select(id);
    fs.note = `${append ? ">> ajoute" : "> écrit"} le texte dans ${pathOf(fs, id)}.`;
  };

  try {
    if (/^[a-z]:$/.test(name)) {
      const drive = fs.drives.find((d) => get(fs, d).name.toLowerCase() === name);
      if (drive === undefined) throw new CmdError("Le lecteur spécifié est introuvable.");
      goTo(fs.here[drive]);
      fs.note = `Vous êtes passé sur le lecteur ${name.toUpperCase()}, dans le dernier dossier visité sur ce lecteur.`;
      return { fs, out, name: "drive" };
    }
    if (flags.has("?")) { out.push(HELP); return { fs, out, name: "help" }; }
    switch (name) {
      case "help": out.push(HELP); break;
      case "cls": return { fs, out, name, clear: true };
      case "cd": {
        if (!args.length) {
          out.push(pathOf(fs, fs.cwd));
          fs.note = `cd sans argument affiche votre position : ${pathOf(fs, fs.cwd)}`;
          break;
        }
        const target = need(fs, args.join(" "));
        if (!get(fs, target).dir) throw new CmdError("Nom de répertoire non valide : c'est un fichier.");
        const drive = driveOf(fs, target);
        if (drive !== driveOf(fs, fs.cwd) && !flags.has("d")) {
          fs.here[drive] = target;
          fs.note = `Sans /d, cd ne change pas de lecteur. Tapez ${get(fs, drive).name} pour y aller, ou utilisez cd /d.`;
          out.push(fs.note);
        } else {
          const from = fs.cwd;
          goTo(target);
          fs.note = `De ${pathOf(fs, from)} à ${pathOf(fs, target)}. Chemin relatif suivi : ${relative(fs, from, target)}`;
        }
        break;
      }
      case "dir": {
        const wanted = args.join(" ") || ".";
        let base: number, filter = /^.*$/;
        if (isMask(wanted)) { const [b, m] = split(wanted); base = need(fs, b); filter = mask(m); }
        else base = need(fs, wanted);
        if (!get(fs, base).dir) { out.push(get(fs, base).name); break; }
        const folders = flags.has("s") ? walk(fs, base).filter((i) => get(fs, i).dir) : [base];
        for (const folder of folders) {
          const list = kids(fs, folder).filter((c) => filter.test(c.name));
          if (flags.has("b")) out.push(...list.map((c) => (flags.has("s") ? pathOf(fs, c.id) : c.name)));
          else out.push(` Répertoire de ${pathOf(fs, folder)}\n\n${list.map((c) => `${c.dir ? "<DIR>     " : String(c.content.length).padStart(9) + " "} ${c.name}`).join("\n") || "(dossier vide)"}\n   ${list.filter((c) => !c.dir).length} fichier(s), ${list.filter((c) => c.dir).length} dossier(s)\n`);
        }
        reveal(fs, base);
        get(fs, base).open = true;
        fs.note = `dir liste le contenu de ${pathOf(fs, base)}. Ajoutez /s pour descendre dans les sous-dossiers.`;
        break;
      }
      case "tree": {
        const base = need(fs, args.join(" ") || ".");
        if (!get(fs, base).dir) throw new CmdError("tree attend un dossier.");
        out.push([pathOf(fs, base), ...treeText(fs, base, flags.has("f"))].join("\n"));
        fs.note = "tree dessine l'arborescence. Par défaut : les dossiers seulement. Avec /f : les fichiers aussi.";
        break;
      }
      case "mkdir": {
        count(1);
        for (const p of args) {
          if (resolve(fs, p) !== undefined) throw new CmdError(`Le sous-répertoire ou le fichier ${p} existe déjà.`);
          const norm = p.replace(/\//g, "\\");
          const prefix = /^([a-z]:)?\\?/i.exec(norm)?.[0] ?? "";
          let at = need(fs, prefix || ".");
          for (const part of norm.slice(prefix.length).split("\\").filter((x) => x && x !== ".")) {
            if (part === "..") { at = get(fs, at).parent ?? at; continue; }
            const found = kid(fs, at, part);
            if (found && !found.dir) throw new CmdError(`${part} existe déjà et c'est un fichier`);
            if (found) at = found.id;
            else { checkName(part); at = add(fs, at, part, true); }
          }
          select(at);
          fs.note = `Dossier créé : ${pathOf(fs, at)}`;
        }
        break;
      }
      case "echo": {
        const raw = (head?.[2] ?? "").trim();
        const redirect = /^(.*?)\s*(>>|>)\s*(.+)$/.exec(raw);
        if (!redirect) {
          if (raw.includes(">")) throw new CmdError("Indiquez un fichier après >");
          out.push(raw);
          break;
        }
        write(redirect[3].replace(/"/g, ""), redirect[1], redirect[2] === ">>");
        break;
      }
      case "type": {
        count(1);
        if (args[0].toLowerCase() === "nul" && args[1] === ">") { count(3); write(args.slice(2).join(" "), "", false); break; }
        const id = need(fs, args.join(" "));
        if (get(fs, id).dir) throw new CmdError("Accès refusé : type lit un fichier, pas un dossier.");
        out.push(get(fs, id).content || "(fichier vide)");
        select(id);
        break;
      }
      case "ren": {
        count(2);
        const id = need(fs, args[0]);
        const item = get(fs, id);
        if (item.parent === null) throw new CmdError("Impossible de renommer un lecteur.");
        busyDir(id);
        const next = args.slice(1).join(" ");
        if (/[\\/:]/.test(next)) throw new CmdError("ren attend un nouveau nom seul, sans chemin. Pour déplacer, utilisez move.");
        checkName(next);
        const clash = kid(fs, item.parent, next);
        if (clash && clash.id !== id) throw new CmdError("Un fichier portant ce nom existe déjà.");
        fs.note = `Renommé : ${item.name} devient ${next}. Le dossier parent ne change pas.`;
        const parent = item.parent;
        detach(fs, id);
        item.name = next;
        attach(fs, id, parent);
        select(id);
        break;
      }
      case "copy": {
        count(2);
        const [src, dest] = args;
        let sources = expand(fs, src);
        if (sources.length === 1 && get(fs, sources[0]).dir) sources = kids(fs, sources[0]).filter((c) => !c.dir).map((c) => c.id);
        else sources = sources.filter((i) => !get(fs, i).dir);
        if (!sources.length) throw new CmdError("Aucun fichier à copier. Pour un dossier entier, utilisez xcopy /e /i.");
        const target = resolve(fs, dest);
        const toDir = target !== undefined && get(fs, target).dir;
        if (!toDir && (sources.length > 1 || dest.endsWith("\\"))) throw new CmdError("Le dossier de destination est introuvable.");
        for (const s of sources) {
          const [dir, n] = toDir ? [target as number, get(fs, s).name] : parentAndName(fs, dest);
          const old = kid(fs, dir, n);
          if (old?.id === s) throw new CmdError("Un fichier ne peut pas être copié sur lui-même.");
          if (old) replace(old);
          select(copyInto(fs, s, dir, n));
        }
        out.push(`        ${sources.length} fichier(s) copié(s).`);
        fs.note = "copy duplique des fichiers : l'original reste à sa place.";
        break;
      }
      case "xcopy": {
        count(2);
        const [src, dest] = args;
        const s = need(fs, src);
        if (!get(fs, s).dir) throw new CmdError("Ici, xcopy copie des dossiers. Pour un fichier, utilisez copy.");
        let target = resolve(fs, dest);
        if (target === undefined) {
          if (!flags.has("i") && !dest.endsWith("\\")) throw new CmdError("La destination n'existe pas. Ajoutez /i pour indiquer que c'est un dossier.");
          const [dir, n] = parentAndName(fs, dest);
          if (inside(fs, dir, s)) throw new CmdError("Copie cyclique impossible.");
          target = add(fs, dir, n, true);
        }
        if (!get(fs, target).dir) throw new CmdError("La destination est un fichier.");
        if (inside(fs, target, s)) throw new CmdError("Copie cyclique impossible.");
        let copied = 0;
        const merge = (from: number, to: number) => {
          for (const c of kids(fs, from)) {
            const old = kid(fs, to, c.name);
            if (!c.dir) {
              if (old) replace(old);
              copyInto(fs, c.id, to, c.name);
              copied++;
            } else if (flags.has("e") || (flags.has("s") && walk(fs, c.id).some((i) => !get(fs, i).dir))) {
              if (old && !old.dir) throw new CmdError(`${old.name} existe déjà et c'est un fichier`);
              merge(c.id, old?.id ?? add(fs, to, c.name, true));
            }
          }
        };
        merge(s, target);
        select(target);
        out.push(`${copied} fichier(s) copié(s)`);
        fs.note = "xcopy copie le contenu d'un dossier. /e inclut tous les sous-dossiers, même vides.";
        break;
      }
      case "move": {
        count(2);
        const [src, dest] = args;
        const sources = expand(fs, src);
        const target = resolve(fs, dest);
        const toDir = target !== undefined && get(fs, target).dir && !sources.includes(target);
        if (!toDir && (sources.length > 1 || dest.endsWith("\\"))) throw new CmdError("Le dossier de destination est introuvable.");
        for (const s of sources) {
          const item = get(fs, s);
          if (item.parent === null) throw new CmdError("Impossible de déplacer un lecteur.");
          const [dir, n] = toDir ? [target as number, item.name] : parentAndName(fs, dest);
          if (item.dir) {
            busyDir(s);
            if (inside(fs, dir, s)) throw new CmdError("Impossible de déplacer un dossier dans lui-même.");
          }
          const old = kid(fs, dir, n);
          if (old && old.id !== s) replace(old);
          else if (old && dir === item.parent && n === item.name) throw new CmdError("La source et la destination sont identiques.");
          detach(fs, s);
          item.name = n;
          attach(fs, s, dir);
          select(s);
        }
        for (const d of fs.drives) if (!inside(fs, fs.here[d], d)) fs.here[d] = d;
        out.push(`        ${sources.length} élément(s) déplacé(s).`);
        fs.note = "move déplace : l'élément quitte son ancien emplacement, et un dossier emporte tout son contenu.";
        break;
      }
      case "del": {
        count(1);
        const doomed = new Set<number>();
        let risky = false;
        for (const p of args) {
          if (flags.has("s") && isMask(p)) {
            const [base, m] = split(p);
            walk(fs, need(fs, base)).filter((i) => !get(fs, i).dir && mask(m).test(get(fs, i).name)).forEach((i) => doomed.add(i));
            continue;
          }
          for (const id of expand(fs, p)) {
            if (get(fs, id).dir) {
              if (isMask(p)) continue;
              risky = true;
              (flags.has("s") ? walk(fs, id) : get(fs, id).children).filter((i) => !get(fs, i).dir).forEach((i) => doomed.add(i));
            } else doomed.add(id);
          }
          if (/(^|\\)\*(\.\*)?$/.test(p)) risky = true;
        }
        if (!doomed.size) throw new CmdError("Aucun fichier à supprimer.");
        if (risky && !confirmed && !flags.has("q")) throw new NeedConfirm(`${doomed.size} fichier(s) seront supprimés. Êtes-vous sûr (O/N) ?`, [...doomed]);
        doomed.forEach((i) => destroy(fs, i));
        fs.note = `${doomed.size} fichier(s) supprimé(s). del ne supprime jamais les dossiers : utilisez rmdir.`;
        break;
      }
      case "rmdir": {
        count(1);
        for (const p of args) {
          const id = need(fs, p);
          const item = get(fs, id);
          if (!item.dir) throw new CmdError("Nom de répertoire non valide : pour un fichier, utilisez del.");
          if (item.parent === null) throw new CmdError("Impossible de supprimer un lecteur.");
          busyDir(id);
          const all = walk(fs, id);
          if (all.length > 1 && !flags.has("s")) throw new CmdError("Le répertoire n'est pas vide. Utilisez rmdir /s pour supprimer toute la branche.");
          if (flags.has("s") && !flags.has("q") && !confirmed) throw new NeedConfirm(`${p}, êtes-vous sûr (O/N) ?`, all);
          fs.note = `${item.name} supprimé${all.length > 1 ? `, avec ${all.length - 1} élément(s) à l'intérieur` : ""}.`;
          destroy(fs, id);
        }
        break;
      }
      default:
        throw new CmdError(`'${name}' n'est pas reconnu en tant que commande interne ou externe. Tapez help.`);
    }
    return { fs, out, name };
  } catch (e) {
    if (e instanceof NeedConfirm) return { fs: current, out: [], name, ask: e.question, doomed: e.doomed };
    if (e instanceof CmdError) return { fs: current, out: [], name, error: e.message };
    throw e;
  }
}

/* ══════════════ Missions et cours ══════════════ */
const P = "C:\\Users\\Peter";
const has = (fs: FS, p: string) => resolve(fs, p) !== undefined;
const at = (fs: FS, p: string) => fs.cwd === resolve(fs, p);
const MISSIONS: { title: string; text: string; cmd: string; done: (fs: FS, c: string, line: string) => boolean }[] = [
  { title: "Où suis-je ?", text: "Affichez le dossier courant.", cmd: "cd", done: (_, c, l) => c === "cd" && /^\s*(cd|chdir)\s*$/i.test(l) },
  { title: "Regarder", text: "Listez le contenu du dossier courant.", cmd: "dir", done: (_, c) => c === "dir" },
  { title: "Descendre", text: "Entrez dans Documents.", cmd: `cd /d ${P}\\Documents`, done: (f, c) => c === "cd" && at(f, `${P}\\Documents`) },
  { title: "Remonter", text: "Revenez dans le dossier parent, Peter.", cmd: "cd ..", done: (f, c) => c === "cd" && at(f, P) },
  { title: "Changer de lecteur", text: "Passez sur le lecteur D:", cmd: "D:", done: (f) => get(f, driveOf(f, f.cwd)).name === "D:" },
  { title: "Créer un dossier", text: "Créez Projets dans C:\\Users\\Peter.", cmd: `mkdir ${P}\\Projets`, done: (f) => has(f, `${P}\\Projets\\`) },
  { title: "Créer un fichier", text: "Créez index.html dans Projets.", cmd: `echo Bonjour > ${P}\\Projets\\index.html`, done: (f) => has(f, `${P}\\Projets\\index.html`) },
  { title: "Copier", text: "Copiez cv.pdf (dans Documents) vers Projets.", cmd: `copy ${P}\\Documents\\cv.pdf ${P}\\Projets`, done: (f) => has(f, `${P}\\Projets\\cv.pdf`) && has(f, `${P}\\Documents\\cv.pdf`) },
  { title: "Déplacer", text: "Déplacez photo.jpg de Downloads vers Pictures.", cmd: `move ${P}\\Downloads\\photo.jpg ${P}\\Pictures`, done: (f) => has(f, `${P}\\Pictures\\photo.jpg`) && !has(f, `${P}\\Downloads\\photo.jpg`) },
  { title: "Renommer", text: "Renommez notes.txt (dans Documents) en todo.txt.", cmd: `ren ${P}\\Documents\\notes.txt todo.txt`, done: (f) => has(f, `${P}\\Documents\\todo.txt`) && !has(f, `${P}\\Documents\\notes.txt`) },
  { title: "Supprimer un fichier", text: "Supprimez setup.exe dans Downloads.", cmd: `del ${P}\\Downloads\\setup.exe`, done: (f, c) => c === "del" && has(f, `${P}\\Downloads`) && !has(f, `${P}\\Downloads\\setup.exe`) },
  { title: "Supprimer une branche", text: "Supprimez le dossier temp et tout son contenu.", cmd: `rmdir /s /q ${P}\\Downloads\\temp`, done: (f, c) => c === "rmdir" && has(f, `${P}\\Downloads`) && !has(f, `${P}\\Downloads\\temp`) },
];

const LESSONS: { title: string; text: string; show: (fs: FS) => number[] }[] = [
  { title: "Lecteurs et racine", text: "C:\\ et D:\\ sont les points de départ. Une racine n'a pas de parent.", show: (f) => f.drives },
  { title: "Dossier et fichier", text: "Un dossier contient des éléments. Un fichier est une feuille, au bout d'une branche.", show: (f) => Object.values(f.items).filter((i) => !i.dir).map((i) => i.id) },
  { title: "Parent", text: "Le dossier juste au-dessus de vous. On y va avec cd ..", show: (f) => [get(f, f.cwd).parent ?? f.cwd] },
  { title: "Enfants", text: "Les éléments directement dans votre dossier. dir les affiche.", show: (f) => get(f, f.cwd).children },
  { title: "Frères", text: "Les éléments qui ont le même parent que votre dossier.", show: (f) => { const p = get(f, f.cwd).parent; return p === null ? [] : get(f, p).children.filter((i) => i !== f.cwd); } },
  { title: "Chemin absolu", text: "Il part d'un lecteur et marche depuis partout : C:\\Users\\Peter\\Pictures", show: (f) => chain(f, resolve(f, `${P}\\Pictures`) ?? f.cwd) },
  { title: "Chemin relatif", text: "Il part de votre position : « . » désigne ici, « .. » le parent.", show: (f) => [f.cwd] },
];

/* ══════════════ Interface ══════════════ */
const THEMES = {
  light: { "--bg": "#eef2f9", "--card": "#ffffff", "--map": "#f8faff", "--dot": "#c9d4ea", "--ink": "#16203a", "--mute": "#5d6a88", "--line": "#d5ddec", "--edge": "#b7c3dc", "--accent": "#2f5bea", "--soft": "#e4ebff", "--folder": "#a96d00", "--foldersoft": "#fff3d6", "--file": "#0b7f72", "--filesoft": "#dcf6f1", "--danger": "#c9304c", "--dangersoft": "#fde6ea", "--term": "#131b33" },
  dark: { "--bg": "#0d1222", "--card": "#161d33", "--map": "#11172a", "--dot": "#2a3556", "--ink": "#e8edfb", "--mute": "#97a4c6", "--line": "#2a3454", "--edge": "#3d4a75", "--accent": "#5b82ff", "--soft": "#222e57", "--folder": "#ffc14d", "--foldersoft": "#3a2f17", "--file": "#4fdcc5", "--filesoft": "#12393a", "--danger": "#ff7b91", "--dangersoft": "#3d1b2a", "--term": "#070a15" },
} as const;
type Theme = keyof typeof THEMES;

const W = 160, GX = 192, GY = 58;

function Icon({ dir }: { dir: boolean }) {
  return dir ? (
    <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" fill="currentColor"><path d="M3 6a2 2 0 012-2h4l2 3h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z" /></svg>
  ) : (
    <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 3h8l5 5v13H6zM14 3v5h5M9 13h7M9 17h5" /></svg>
  );
}

function Btn({ children, onClick, tone = "plain", disabled, label }: { children: ReactNode; onClick: () => void; tone?: "plain" | "main" | "danger"; disabled?: boolean; label?: string }) {
  const tones = {
    plain: "border-[var(--line)] bg-[var(--card)] hover:border-[var(--accent)] hover:bg-[var(--soft)]",
    main: "border-[var(--accent)] bg-[var(--accent)] text-white hover:brightness-110",
    danger: "border-[var(--line)] bg-[var(--card)] text-[var(--danger)] hover:border-[var(--danger)] hover:bg-[var(--dangersoft)]",
  };
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick}
      className={`whitespace-nowrap rounded-lg border px-3 py-1.5 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)] disabled:pointer-events-none disabled:opacity-40 ${tones[tone]}`}>
      {children}
    </button>
  );
}

type Dialog = { title: string; text: string; ok: string; value?: string; options?: string[]; details?: string; danger?: boolean; submit: (value: string) => void };

function Modal({ dialog, close }: { dialog: Dialog; close: () => void }) {
  const [value, setValue] = useState(dialog.value ?? dialog.options?.[0] ?? "");
  const field = "my-3 w-full rounded-lg border border-[var(--line)] bg-[var(--card)] p-2.5 outline-none focus:border-[var(--accent)]";
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onKeyDown={(e) => e.key === "Escape" && close()}>
      <form role="dialog" aria-modal="true" aria-label={dialog.title} className="w-full max-w-md rounded-2xl bg-[var(--card)] p-6 shadow-2xl"
        onSubmit={(e) => { e.preventDefault(); close(); dialog.submit(value.trim()); }}>
        <h3 className="text-lg font-bold">{dialog.title}</h3>
        <p className="mt-1 text-[var(--mute)]">{dialog.text}</p>
        {dialog.value !== undefined && <input autoFocus className={field} value={value} onChange={(e) => setValue(e.target.value)} />}
        {dialog.options && <select autoFocus className={field} value={value} onChange={(e) => setValue(e.target.value)}>{dialog.options.map((o) => <option key={o}>{o}</option>)}</select>}
        {dialog.details && <pre className="mt-3 max-h-52 overflow-auto rounded-lg bg-[var(--dangersoft)] p-3 font-mono text-xs">{dialog.details}</pre>}
        <div className="mt-4 flex justify-end gap-2">
          <Btn onClick={close}>Annuler</Btn>
          <button type="submit" autoFocus={dialog.value === undefined && !dialog.options}
            className={`rounded-lg px-4 py-1.5 text-white ${dialog.danger ? "bg-[#c9304c]" : "bg-[var(--accent)]"}`}>{dialog.ok}</button>
        </div>
      </form>
    </div>
  );
}

const WELCOME: Line = { text: "Invite de commandes Arbor. Tapez help pour voir les commandes. Chaque bouton écrit aussi sa commande ici.", kind: "ok" };

export default function ArborescencePage() {
  const [theme, setTheme] = useState<Theme>("light");
  const [ready, setReady] = useState(false);
  const [fs, setFs] = useState<FS>(createFS);
  const [history, setHistory] = useState<FS[]>([]);
  const [lines, setLines] = useState<Line[]>([WELCOME]);
  const [input, setInput] = useState("");
  const [typed, setTyped] = useState<string[]>([]);
  const [cursor, setCursor] = useState(0);
  const [pending, setPending] = useState<{ line: string; doomed: number[] } | null>(null);
  const [tab, setTab] = useState<"actions" | "missions" | "cours">("actions");
  const [progress, setProgress] = useState(0);
  const [hint, setHint] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);
  const [lit, setLit] = useState<number[]>([]);
  const [cam, setCam] = useState({ x: 20, y: 20, s: 0.85, smooth: false });
  const [route, setRoute] = useState<{ ids: number[]; step: number } | null>(null);
  const [ghost, setGhost] = useState<{ x: number; y: number; text: string; over?: number } | null>(null);

  const view = useRef<HTMLDivElement>(null);
  const term = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; node?: number; moved: boolean; over?: number } | null>(null);
  const pinch = useRef(0);
  const lastTap = useRef({ id: 0, t: 0 });

  /* ── Disposition de l'arbre ── */
  const layout = (tree: FS) => {
    const pos = new Map<number, { x: number; y: number }>();
    let row = 0;
    const place = (id: number, depth: number): number => {
      const item = get(tree, id);
      const shown = item.dir && item.open ? item.children : [];
      const ys = shown.map((c) => place(c, depth + 1));
      const y = ys.length ? (ys[0] + ys[ys.length - 1]) / 2 : row++ * GY;
      pos.set(id, { x: depth * GX, y });
      return y;
    };
    tree.drives.forEach((d) => { place(d, 0); row += 0.5; });
    return pos;
  };
  const pos = layout(fs);

  /* ── Caméra ── */
  const centerOn = (tree: FS, id: number, scale?: number) => {
    const p = layout(tree).get(id), box = view.current;
    if (!p || !box) return;
    setCam((c) => {
      const s = scale ?? c.s;
      return { s, smooth: true, x: box.clientWidth / 2 - (p.x + W / 2 + 60) * s, y: box.clientHeight / 2 - (p.y + 22) * s };
    });
  };
  const fit = (tree: FS, min = 0.25) => {
    const box = view.current;
    if (!box) return;
    const all = [...layout(tree).values()];
    const w = Math.max(...all.map((p) => p.x)) + W, h = Math.max(...all.map((p) => p.y)) + 44;
    const s = Math.max(min, Math.min(1.15, (box.clientWidth - 30) / w, (box.clientHeight - 110) / h));
    if (w * s > box.clientWidth) centerOn(tree, tree.cwd, s);
    else setCam({ s, smooth: true, x: (box.clientWidth - w * s) / 2, y: (box.clientHeight - h * s) / 2 });
  };
  const zoom = (factor: number, cx?: number, cy?: number) => {
    const box = view.current;
    if (!box) return;
    setCam((c) => {
      const s = Math.max(0.25, Math.min(2, c.s * factor));
      const x = cx ?? box.clientWidth / 2, y = cy ?? box.clientHeight / 2;
      return { s, smooth: false, x: x - ((x - c.x) * s) / c.s, y: y - ((y - c.y) * s) / c.s };
    });
  };

  /* ── Effets ── */
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem("arbor-theme"); } catch {}
    if (saved === "light" || saved === "dark") setTheme(saved);
    else if (matchMedia("(prefers-color-scheme: dark)").matches) setTheme("dark");
    setReady(true);
  }, []);
  useEffect(() => {
    const frame = requestAnimationFrame(() => fit(fs, window.innerWidth < 768 ? 0.75 : 0.8));
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const box = view.current;
    if (!box) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = box.getBoundingClientRect();
      zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - r.left, e.clientY - r.top);
    };
    box.addEventListener("wheel", wheel, { passive: false });
    return () => box.removeEventListener("wheel", wheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (term.current) term.current.scrollTop = term.current.scrollHeight; }, [lines]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!lit.length) return;
    const t = setTimeout(() => setLit([]), 3000);
    return () => clearTimeout(t);
  }, [lit]);
  useEffect(() => {
    if (!route) return;
    const t = setTimeout(
      () => setRoute(route.step + 1 < route.ids.length ? { ...route, step: route.step + 1 } : null),
      route.step === 0 ? 80 : 500,
    );
    return () => clearTimeout(t);
  }, [route]);

  const toggleTheme = () => {
    const next: Theme = theme === "light" ? "dark" : "light";
    setTheme(next);
    try { localStorage.setItem("arbor-theme", next); } catch {}
  };

  /* ── Exécution ── */
  const travel = (tree: FS, from: number, to: number) => {
    const a = chain(tree, from), b = chain(tree, to);
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    // d'un lecteur à l'autre, le saut est direct
    const ids = i === 0 ? [from, to] : [...a.slice(i - 1).reverse(), ...b.slice(i)];
    if (ids.length > 1) setRoute({ ids, step: 0 });
  };

  const run = (line: string, confirmed = false, echo = true) => {
    const result = execute(fs, line, confirmed);
    const added: Line[] = echo ? [{ text: `${pathOf(fs, fs.cwd)}>${line}`, kind: "in" }] : [];
    setPending(null);
    if (result.ask) {
      setLines((l) => [...l, ...added, { text: result.ask as string, kind: "err" }]);
      setPending({ line, doomed: result.doomed ?? [] });
      return;
    }
    if (result.error) {
      setLines((l) => [...l, ...added, { text: result.error as string, kind: "err" }]);
      setToast({ text: result.error, bad: true });
      return;
    }
    if (result.clear) { setLines([]); return; }
    setLines((l) => [...l, ...added, ...result.out.map((text): Line => ({ text, kind: "out" }))].slice(-200));
    const next = result.fs;
    const structure = (f: FS) => JSON.stringify(Object.values(f.items).map((i) => [i.id, i.name, i.parent, i.content]));
    if (structure(fs) !== structure(next)) setHistory((h) => [...h.slice(-49), fs]);
    setFs(next);
    if (next.cwd !== fs.cwd) {
      travel(next, fs.cwd, next.cwd);
      centerOn(next, next.cwd);
    }
    if (progress < MISSIONS.length && MISSIONS[progress].done(next, result.name, line)) {
      setProgress(progress + 1);
      setHint(false);
      setToast({ text: progress + 1 === MISSIONS.length ? "Bravo, toutes les missions sont réussies !" : `Mission « ${MISSIONS[progress].title} » réussie` });
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = input.trim();
    if (!value) return;
    setInput("");
    if (pending) {
      setLines((l) => [...l, { text: value, kind: "in" }]);
      if (/^(o|oui|y|yes)$/i.test(value)) run(pending.line, true, false);
      else setPending(null);
      return;
    }
    setTyped((t) => [...t, value]);
    setCursor(typed.length + 1);
    run(value);
  };

  const termKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const i = Math.max(0, Math.min(typed.length, cursor + (e.key === "ArrowUp" ? -1 : 1)));
      setCursor(i);
      setInput(typed[i] ?? "");
    }
    if (e.key === "Tab" && input) {
      const word = /("[^"]*|[^\s"]*)$/.exec(input)?.[0] ?? "";
      const clean = word.replace(/"/g, "");
      const cut = clean.lastIndexOf("\\");
      const base = clean.slice(0, cut + 1), start = clean.slice(cut + 1).toLowerCase();
      const dir = base ? resolve(fs, base) : fs.cwd;
      if (dir === undefined) return;
      const found = kids(fs, dir).filter((c) => c.name.toLowerCase().startsWith(start));
      if (!found.length) return;
      e.preventDefault();
      if (found.length === 1) setInput(input.slice(0, input.length - word.length) + quote(base + found[0].name));
      else setLines((l) => [...l, { text: found.map((c) => c.name).join("   "), kind: "out" }]);
    }
  };

  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory(history.slice(0, -1));
    setPending(null);
    setFs({ ...last, note: "La dernière modification est annulée. Sous CMD, del et rmdir n'envoient rien à la Corbeille." });
  };

  const reset = () => {
    const fresh = createFS();
    setFs(fresh); setHistory([]); setLines([WELCOME]); setProgress(0); setPending(null); setTyped([]); setCursor(0); setHint(false);
    fit(fresh, 0.8);
  };

  const update = (change: (draft: FS) => void) => {
    const draft = structuredClone(fs);
    change(draft);
    setFs(draft);
    return draft;
  };
  const choose = (id: number) => { update((d) => { d.sel = id; reveal(d, id); }); setTab("actions"); };
  const toggle = (id: number) => update((d) => {
    get(d, id).open = !get(d, id).open;
    if (!get(d, id).open && inside(d, d.sel, id)) d.sel = id;
  });
  const enter = (id: number) => run(`cd /d ${quote(pathOf(fs, id))}`);
  const transferCmd = (source: number, dest: number, copy: boolean) => {
    const from = quote(pathOf(fs, source));
    if (!copy) return `move ${from} ${quote(pathOf(fs, dest))}`;
    if (!get(fs, source).dir) return `copy ${from} ${quote(pathOf(fs, dest))}`;
    return `xcopy ${from} ${quote(pathOf(fs, dest).replace(/\\?$/, "\\") + get(fs, source).name)} /e /i`;
  };

  const askDelete = (id: number) => {
    const item = get(fs, id);
    if (item.parent === null) return;
    const all = walk(fs, id);
    setPending({ line: "", doomed: all });
    setDialog({
      title: `Supprimer ${item.name} ?`, text: `${all.length} élément(s) seront supprimés définitivement.`, ok: "Supprimer", danger: true,
      details: [item.name, ...(item.dir ? treeText(fs, id, true) : [])].join("\n"),
      submit: () => run(`${item.dir ? "rmdir /s /q" : "del /q"} ${quote(pathOf(fs, id))}`),
    });
  };
  const askCreate = (parent: number, folder: boolean) => setDialog({
    title: folder ? "Nouveau dossier" : "Nouveau fichier", text: `Dans ${pathOf(fs, parent)}`, ok: "Créer", value: "",
    submit: (v) => {
      if (!v || /[\\/:*?"<>|]/.test(v)) return setToast({ text: "Nom invalide", bad: true });
      if (kid(fs, parent, v)) return setToast({ text: `${v} existe déjà ici`, bad: true });
      const full = quote(pathOf(fs, parent).replace(/\\?$/, "\\") + v);
      run(folder ? `mkdir ${full}` : `type nul > ${full}`);
    },
  });
  const askRename = (id: number) => setDialog({
    title: "Renommer", text: pathOf(fs, id), ok: "Renommer", value: get(fs, id).name,
    submit: (v) => { if (v && v !== get(fs, id).name) run(`ren ${quote(pathOf(fs, id))} ${quote(v)}`); },
  });
  const askTransfer = (id: number, copy: boolean) => {
    const targets = Object.values(fs.items).filter((d) => d.dir && d.id !== get(fs, id).parent && !inside(fs, d.id, id)).map((d) => pathOf(fs, d.id)).sort();
    setDialog({
      title: `${copy ? "Copier" : "Déplacer"} ${get(fs, id).name}`, text: "Choisissez le dossier de destination.", ok: copy ? "Copier" : "Déplacer", options: targets,
      submit: (v) => { const dest = resolve(fs, v); if (dest !== undefined) run(transferCmd(id, dest, copy)); },
    });
  };
  const closeDialog = () => { setDialog(null); setPending(null); };

  /* ── Souris et tactile ── */
  const nodeAt = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-node]");
    return el ? Number(el.dataset.node) : undefined;
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button > 0 || (e.target as HTMLElement).closest("button")) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = Math.hypot(a.x - b.x, a.y - b.y);
      drag.current = null; setGhost(null);
      return;
    }
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-node]");
    drag.current = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, node: el ? Number(el.dataset.node) : undefined, moved: false };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y), r = e.currentTarget.getBoundingClientRect();
      if (pinch.current) zoom(dist / pinch.current, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      pinch.current = dist;
      return;
    }
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 7) return;
    d.moved = true;
    if (d.node !== undefined && get(fs, d.node).parent !== null) {
      const over = nodeAt(e.clientX, e.clientY);
      d.over = over !== undefined && get(fs, over).dir && over !== get(fs, d.node).parent && !inside(fs, over, d.node) ? over : undefined;
      setGhost({ x: e.clientX, y: e.clientY, over: d.over, text: `${e.ctrlKey || e.metaKey ? "Copier" : "Déplacer"} ${get(fs, d.node).name}` });
    } else setCam((c) => ({ ...c, smooth: false, x: d.cx + dx, y: d.cy + dy }));
  };
  const up = (e: PointerEvent<HTMLDivElement>, cancelled = false) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const d = drag.current;
    drag.current = null; pinch.current = 0; setGhost(null);
    if (!d || cancelled || d.node === undefined) return;
    if (d.over !== undefined) return run(transferCmd(d.node, d.over, e.ctrlKey || e.metaKey));
    if (d.moved) return;
    const now = Date.now();
    const double = lastTap.current.id === d.node && now - lastTap.current.t < 400;
    lastTap.current = { id: d.node, t: now };
    if (double && get(fs, d.node).dir) enter(d.node);
    else choose(d.node);
  };

  /* ── Rendu ── */
  const path = chain(fs, fs.cwd);
  const sel = get(fs, fs.sel);
  const rel = relative(fs, fs.cwd, sel.id);
  const otherDrive = driveOf(fs, sel.id) !== driveOf(fs, fs.cwd);
  const doomed = new Set(pending?.doomed);
  const walker = route ? pos.get(route.ids[route.step]) : undefined;
  const panel = "flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)]";
  const code = "block break-all rounded-md bg-[var(--bg)] px-2.5 py-2 font-mono text-xs";

  const explorerRow = (id: number): ReactNode => {
    const item = get(fs, id);
    return (
      <li key={id}>
        <div className={`flex items-center gap-1 rounded-md pr-1 hover:bg-[var(--bg)] ${id === fs.sel ? "bg-[var(--soft)]" : ""} ${id === fs.cwd ? "font-bold text-[var(--accent)]" : ""}`}>
          <button type="button" aria-label={item.open ? "Replier" : "Déplier"} onClick={() => toggle(id)}
            className={`w-5 shrink-0 text-[var(--mute)] transition-transform ${item.open ? "rotate-90" : ""} ${item.children.length ? "" : "invisible"}`}>›</button>
          <button type="button" className="flex flex-1 items-center gap-1.5 whitespace-nowrap py-1 text-left"
            onClick={() => { choose(id); centerOn(fs, id); }} onDoubleClick={() => item.dir && enter(id)}>
            <span className={item.dir ? "text-[var(--folder)]" : "text-[var(--file)]"}><Icon dir={item.dir} /></span>{item.name}
          </button>
        </div>
        {item.dir && item.open && item.children.length > 0 && <ul className="ml-3 border-l border-[var(--line)] pl-1">{item.children.map(explorerRow)}</ul>}
      </li>
    );
  };

  return (
    <div
      style={{ ...THEMES[theme], colorScheme: theme } as CSSProperties}
      className={`grid min-h-dvh grid-cols-1 gap-2.5 bg-[var(--bg)] p-2.5 text-sm text-[var(--ink)] transition-colors md:h-dvh md:grid-cols-[minmax(0,1fr)_300px] md:grid-rows-[auto_minmax(0,1fr)_230px] xl:grid-cols-[250px_minmax(0,1fr)_330px] ${ready ? "" : "invisible"}`}
    >
      <style>{`@keyframes arbor-flow{to{stroke-dashoffset:-15}}@keyframes arbor-shake{25%{margin-left:-3px}75%{margin-left:3px}}@media(prefers-reduced-motion:reduce){.arbor-anim{animation:none!important;transition:none!important}}`}</style>

      <header className="flex flex-wrap items-center gap-3 md:col-span-2 xl:col-span-3">
        <div className="flex items-center gap-2 text-xl font-bold tracking-tight">
          <svg width="30" height="30" viewBox="0 0 30 30" fill="none" strokeWidth="2.5"><path d="M7 15h7M14 15V7h6M14 15v8h6" stroke="var(--accent)" /><circle cx="5" cy="15" r="4" fill="var(--accent)" /><circle cx="23" cy="7" r="4" fill="var(--folder)" /><circle cx="23" cy="23" r="4" fill="var(--file)" /></svg>
          Arbor
        </div>
        <nav aria-label="Chemin du dossier courant" className="order-last flex w-full items-center overflow-x-auto rounded-xl border border-[var(--line)] bg-[var(--card)] px-2 py-1 font-mono text-[13px] sm:order-none sm:w-auto sm:flex-1">
          {path.map((id, i) => (
            <span key={id} className="flex items-center">
              {i > 0 && <span className="text-[var(--mute)]">\</span>}
              <button type="button" onClick={() => enter(id)} className={`whitespace-nowrap rounded-md px-2 py-1 ${id === fs.cwd ? "bg-[var(--accent)] text-white" : "hover:bg-[var(--soft)]"}`}>{get(fs, id).name}</button>
            </span>
          ))}
        </nav>
        <div className="ml-auto flex gap-2">
          <Btn onClick={toggleTheme} label={theme === "light" ? "Passer en mode sombre" : "Passer en mode clair"}>
            {theme === "light" ? (
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor"><path d="M20 15.5A9 9 0 018.500 4a9 9 0 1011.5 11.500z" /></svg>
            ) : (
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="4.5" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M19 5l-1.500 1.500M6.500 17.500L5 19" /></svg>
            )}
          </Btn>
          <Btn onClick={undo} disabled={!history.length}>Annuler</Btn>
          <Btn onClick={() => setDialog({ title: "Tout réinitialiser ?", text: "L'arbre et les missions reviennent au début.", ok: "Réinitialiser", danger: true, submit: reset })}>Réinitialiser</Btn>
        </div>
      </header>

      <aside className={`${panel} order-last max-h-80 md:hidden xl:order-none xl:row-span-2 xl:flex xl:max-h-none`}>
        <h2 className="border-b border-[var(--line)] px-4 py-3 font-semibold">Explorateur</h2>
        <ul className="flex-1 overflow-auto p-2">{fs.drives.map(explorerRow)}</ul>
      </aside>

      <main className={`${panel} relative h-[55dvh] md:h-auto`}
        style={{ backgroundColor: "var(--map)", backgroundImage: "radial-gradient(var(--dot) 1px, transparent 1.4px)", backgroundSize: "22px 22px" }}>
        <div ref={view} className="absolute inset-0 cursor-grab touch-none overflow-hidden active:cursor-grabbing"
          onPointerDown={down} onPointerMove={move} onPointerUp={(e) => up(e)} onPointerCancel={(e) => up(e, true)}>
          <div className={`arbor-anim absolute left-0 top-0 origin-top-left ${cam.smooth ? "transition-transform duration-500 ease-out" : ""}`}
            style={{ transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.s})` }}>
            <svg width="1" height="1" className="pointer-events-none absolute overflow-visible">
              {[...pos].sort(([a], [b]) => Number(path.includes(a)) - Number(path.includes(b))).map(([id, b]) => {
                const parent = get(fs, id).parent;
                if (parent === null) return null;
                const a = pos.get(parent) as { x: number; y: number };
                const x1 = a.x + W, mid = (x1 + b.x) / 2, on = path.includes(id);
                return <path key={id} className="arbor-anim" fill="none" stroke={on ? "var(--accent)" : "var(--edge)"} strokeWidth={on ? 3.5 : 2}
                  strokeDasharray={on ? "9 6" : undefined} style={on ? { animation: "arbor-flow 1s linear infinite" } : undefined}
                  d={`M${x1} ${a.y + 22}C${mid} ${a.y + 22} ${mid} ${b.y + 22} ${b.x} ${b.y + 22}`} />;
              })}
            </svg>
            {[...pos].map(([id, p]) => {
              const item = get(fs, id), current = id === fs.cwd, bad = doomed.has(id);
              const look = bad ? "border-[var(--danger)] bg-[var(--dangersoft)] text-[var(--danger)]"
                : current ? "border-[var(--accent)] bg-[var(--accent)] text-white ring-4 ring-[var(--soft)]"
                : `bg-[var(--card)] ${path.includes(id) ? "border-[var(--accent)]" : "border-[var(--line)]"}`;
              return (
                <div key={id} data-node={id} tabIndex={0} title={pathOf(fs, id)}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === "Enter") choose(id);
                    if (e.key === "Delete") askDelete(id);
                  }}
                  className="arbor-anim absolute left-0 top-0 transition-transform duration-500 ease-out"
                  style={{ transform: `translate(${p.x}px, ${p.y}px)` }}>
                  {current && <span className="absolute -top-6 left-3 whitespace-nowrap rounded-md bg-[var(--ink)] px-2 py-0.5 text-[11px] text-[var(--card)]">Vous êtes ici</span>}
                  <div style={bad ? { animation: "arbor-shake .35s infinite" } : undefined}
                    className={`arbor-anim flex h-11 w-40 cursor-pointer select-none items-center gap-2 border-[1.5px] px-2 shadow-sm transition-colors hover:shadow-lg ${item.dir ? "rounded-l-3xl rounded-r-lg" : "rounded-lg"} ${look} ${id === fs.sel ? "outline-dashed outline-2 outline-offset-2 outline-[var(--ink)]" : ""} ${ghost?.over === id || lit.includes(id) || (route && route.ids[route.step] === id) ? "!ring-4 !ring-amber-400" : ""}`}>
                    <span className={`grid h-7 w-7 shrink-0 place-items-center ${item.dir ? "rounded-full bg-[var(--foldersoft)] text-[var(--folder)]" : "rounded-md bg-[var(--filesoft)] text-[var(--file)]"}`}><Icon dir={item.dir} /></span>
                    <span className="flex-1 truncate text-[13px] font-semibold">{item.parent === null ? `Lecteur ${item.name}` : item.name}</span>
                    {item.dir && item.children.length > 0 && (
                      <button type="button" onClick={() => toggle(id)} aria-label={item.open ? "Replier" : "Déplier"} className="rounded-full bg-[var(--bg)] px-2 text-[11px] text-[var(--mute)]">
                        {item.open ? "−" : `+${item.children.length}`}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {walker && <span className="arbor-anim pointer-events-none absolute left-0 top-0 h-5 w-5 rounded-full border-[3px] border-white bg-amber-400 shadow-lg transition-transform duration-500 ease-in-out" style={{ transform: `translate(${walker.x + 12}px, ${walker.y + 12}px)` }} />}
          </div>
        </div>
        <p className="pointer-events-none absolute left-3 right-3 top-2.5 hidden text-xs text-[var(--mute)] md:block">Clic : choisir. Double-clic : entrer. Glisser sur un dossier : déplacer (Ctrl : copier).</p>
        <div className="absolute bottom-2 right-2 flex max-w-full gap-1 text-xs sm:text-sm">
          <Btn onClick={() => zoom(1 / 1.2)} label="Dézoomer">−</Btn>
          <Btn onClick={() => zoom(1.2)} label="Zoomer">+</Btn>
          <Btn onClick={() => fit(fs)}>Tout voir</Btn>
          <Btn onClick={() => { const d = update((x) => reveal(x, x.cwd)); centerOn(d, d.cwd, 1); }}>Ma position</Btn>
          <Btn onClick={() => { const d = update((x) => Object.values(x.items).forEach((i) => (i.open = true))); fit(d); }}>Tout déplier</Btn>
        </div>
      </main>

      <aside className={`${panel} max-h-[75dvh] md:row-span-2 md:max-h-none`}>
        <div className="grid grid-cols-3 gap-1 border-b border-[var(--line)] p-2">
          {(["actions", "missions", "cours"] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTab(t)} className={`rounded-lg py-1.5 capitalize ${tab === t ? "bg-[var(--ink)] text-[var(--card)]" : "hover:bg-[var(--soft)]"}`}>{t}</button>
          ))}
        </div>
        <div className="flex-1 overflow-auto p-3">
          {tab === "actions" && (
            <div className="space-y-4">
              <p className="rounded-r-lg border-l-4 border-[var(--accent)] bg-[var(--soft)] p-3 leading-relaxed [overflow-wrap:anywhere]">{fs.note}</p>
              <div>
                <h3 className={`flex items-center gap-2 break-all text-lg font-bold ${sel.dir ? "text-[var(--folder)]" : "text-[var(--file)]"}`}><Icon dir={sel.dir} /><span className="text-[var(--ink)]">{sel.name}</span></h3>
                <p className="mt-1 text-xs text-[var(--mute)]">{sel.parent === null ? "Lecteur (racine)" : sel.dir ? "Dossier" : "Fichier (feuille)"}, niveau {chain(fs, sel.id).length - 1}{sel.dir && `, ${sel.children.length} enfant(s), ${walk(fs, sel.id).length - 1} descendant(s)`}</p>
              </div>
              <div><h4 className="mb-1.5 font-semibold">Chemin absolu</h4><span className={code}>{pathOf(fs, sel.id)}</span></div>
              <div>
                <h4 className="mb-1.5 font-semibold">Chemin relatif depuis votre position</h4>
                <span className={code}>{rel}</span>
                {otherDrive ? <p className="mt-1.5 text-xs text-[var(--mute)]">Autre lecteur : seul le chemin absolu fonctionne.</p> : (
                  <div className="mt-2 flex flex-wrap gap-1 font-mono text-xs">
                    {rel === "." ? <span className="rounded bg-[var(--foldersoft)] px-2 py-1">vous y êtes</span>
                      : rel.split("\\").map((part, i) => <span key={i} className={`rounded px-2 py-1 ${part === ".." ? "bg-[var(--dangersoft)]" : "bg-[var(--foldersoft)]"}`}>{part === ".." ? ".. monter" : `entrer : ${part}`}</span>)}
                  </div>
                )}
                <div className="mt-2"><Btn disabled={sel.id === fs.cwd} onClick={() => { const d = update((x) => { reveal(x, x.sel); reveal(x, x.cwd); }); travel(d, d.cwd, d.sel); }}>Animer le trajet</Btn></div>
              </div>
              <div>
                <h4 className="mb-1.5 font-semibold">Se déplacer</h4>
                <div className="grid grid-cols-2 gap-1.5">
                  <Btn tone="main" disabled={!sel.dir || sel.id === fs.cwd} onClick={() => enter(sel.id)}>Entrer ici (cd)</Btn>
                  <Btn disabled={path.length < 2} onClick={() => run("cd ..")}>Remonter (cd ..)</Btn>
                  <Btn onClick={() => run("cd \\")}>Racine (cd \)</Btn>
                  <Btn onClick={() => run(get(fs, path[0]).name === "C:" ? "D:" : "C:")}>Aller sur {get(fs, path[0]).name === "C:" ? "D:" : "C:"}</Btn>
                </div>
              </div>
              <div>
                <h4 className="mb-1.5 font-semibold">{sel.dir ? "Agir dans ce dossier" : "Agir sur ce fichier"}</h4>
                <div className="grid grid-cols-2 gap-1.5">
                  {sel.dir ? <><Btn onClick={() => askCreate(sel.id, true)}>Nouveau dossier</Btn><Btn onClick={() => askCreate(sel.id, false)}>Nouveau fichier</Btn></>
                    : <Btn onClick={() => run(`type ${quote(pathOf(fs, sel.id))}`)}>Lire (type)</Btn>}
                  <Btn disabled={sel.parent === null} onClick={() => askRename(sel.id)}>Renommer</Btn>
                  <Btn disabled={sel.parent === null} onClick={() => askTransfer(sel.id, true)}>Copier vers…</Btn>
                  <Btn disabled={sel.parent === null} onClick={() => askTransfer(sel.id, false)}>Déplacer vers…</Btn>
                  <Btn tone="danger" disabled={sel.parent === null} onClick={() => askDelete(sel.id)}>Supprimer</Btn>
                </div>
              </div>
            </div>
          )}
          {tab === "missions" && (
            <div className="space-y-2">
              <b>{progress} / {MISSIONS.length} missions</b>
              <div className="h-2 overflow-hidden rounded-full bg-[var(--bg)]"><div className="h-full bg-[var(--file)] transition-all duration-700" style={{ width: `${(progress / MISSIONS.length) * 100}%` }} /></div>
              {MISSIONS.map((m, i) => (
                <div key={m.title} className={`flex gap-2.5 rounded-xl border p-3 ${i === progress ? "border-2 border-[var(--accent)]" : "border-[var(--line)]"} ${i < progress ? "opacity-60" : ""}`}>
                  <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs ${i < progress ? "bg-[var(--file)] text-[var(--card)]" : "bg-[var(--bg)]"}`}>{i < progress ? "✓" : i + 1}</span>
                  <div className="min-w-0">
                    <b>{m.title}</b>
                    {i === progress && (
                      <>
                        <p className="mt-1">{m.text}</p>
                        <div className="mt-2 flex gap-1.5"><Btn onClick={() => setHint(true)}>Voir la commande</Btn><Btn onClick={() => { setProgress(i + 1); setHint(false); }}>Passer</Btn></div>
                        {hint && <span className={`${code} mt-2`}>{m.cmd}</span>}
                      </>
                    )}
                  </div>
                </div>
              ))}
              <Btn onClick={() => { reset(); setTab("missions"); }}>Recommencer les missions</Btn>
            </div>
          )}
          {tab === "cours" && (
            <div className="space-y-2">
              <p className="text-[var(--mute)]">Touchez une notion pour la voir s'allumer sur l'arbre.</p>
              {LESSONS.map((l) => (
                <button key={l.title} type="button" className="block w-full rounded-xl border border-[var(--line)] p-3 text-left transition hover:border-[var(--accent)] hover:bg-[var(--soft)]"
                  onClick={() => {
                    const ids = l.show(fs);
                    if (!ids.length) return setToast({ text: "Rien à montrer ici : changez de dossier", bad: true });
                    const d = update((x) => ids.forEach((i) => reveal(x, i)));
                    setLit(ids); fit(d);
                    if (window.innerWidth < 768) view.current?.scrollIntoView({ behavior: "smooth" });
                  }}>
                  <b className="block">{l.title}</b><span className="text-[13px] text-[var(--mute)]">{l.text}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </aside>

      <section className="flex h-64 min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--term)] font-mono text-[12.5px] text-slate-200 md:h-auto">
        <div className="border-b border-white/10 px-4 py-1.5 text-slate-400">Invite de commandes</div>
        <div ref={term} aria-live="polite" className="flex-1 overflow-auto whitespace-pre-wrap break-words px-4 py-2 leading-relaxed">
          {lines.map((l, i) => <div key={i} className={{ in: "text-white", out: "text-slate-300", err: "text-rose-300", ok: "text-teal-300" }[l.kind]}>{l.text}</div>)}
        </div>
        <form onSubmit={submit} className="flex items-center gap-1 px-4 pb-3 pt-1.5">
          <label htmlFor="cmd" className="max-w-[60%] truncate text-teal-300">{pending && pending.line ? "(O/N)" : `${pathOf(fs, fs.cwd)}>`}</label>
          <input id="cmd" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={termKey} autoComplete="off" autoCapitalize="off" spellCheck={false}
            placeholder="tapez help" className="min-w-0 flex-1 bg-transparent text-base text-white outline-none placeholder:text-slate-500 md:text-[12.5px]" />
        </form>
      </section>

      {dialog && <Modal dialog={dialog} close={closeDialog} />}
      {ghost && <div className="pointer-events-none fixed z-50 rounded-lg bg-[var(--ink)] px-3 py-1.5 text-[var(--card)]" style={{ left: ghost.x + 12, top: ghost.y + 12 }}>{ghost.text}</div>}
      {toast && <div role="status" className={`pointer-events-none fixed left-1/2 top-16 z-[60] w-max max-w-[92vw] -translate-x-1/2 rounded-full px-5 py-2.5 text-center shadow-lg ${toast.bad ? "bg-[#c9304c] text-white" : "bg-[var(--ink)] text-[var(--card)]"}`}>{toast.text}</div>}
    </div>
  );
}
