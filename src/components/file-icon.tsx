import type React from "react";
import type { IconType } from "react-icons";
import {
  PiFileArchiveDuotone,
  PiFileAudioDuotone,
  PiFileCodeDuotone,
  PiFileCsvDuotone,
  PiFileDocDuotone,
  PiFileDuotone,
  PiFileHtmlDuotone,
  PiFileImageDuotone,
  PiFileJpgDuotone,
  PiFileMdDuotone,
  PiFilePdfDuotone,
  PiFilePngDuotone,
  PiFilePptDuotone,
  PiFileSqlDuotone,
  PiFileSvgDuotone,
  PiFileTxtDuotone,
  PiFileVideoDuotone,
  PiFileXlsDuotone,
  PiFileZipDuotone,
} from "react-icons/pi";
import { cn } from "@/lib/utils";

/**
 * Icônes de fichiers (Phosphor, variante « duotone ») avec une couleur par famille :
 * PDF rouge · Word bleu · Excel/CSV vert · PowerPoint rose · images orange ·
 * archives ambre · vidéo violet · audio fuchsia · code cyan · texte gris.
 */
type Tone = "red" | "blue" | "green" | "rose" | "orange" | "amber" | "violet" | "fuchsia" | "cyan" | "slate";

const TONES: Record<Tone, { icon: string; tile: string }> = {
  red: { icon: "text-red-600 dark:text-red-400", tile: "bg-red-50 dark:bg-red-500/10" },
  blue: { icon: "text-blue-600 dark:text-blue-400", tile: "bg-blue-50 dark:bg-blue-500/10" },
  green: { icon: "text-emerald-600 dark:text-emerald-400", tile: "bg-emerald-50 dark:bg-emerald-500/10" },
  rose: { icon: "text-rose-600 dark:text-rose-400", tile: "bg-rose-50 dark:bg-rose-500/10" },
  orange: { icon: "text-orange-500 dark:text-orange-400", tile: "bg-orange-50 dark:bg-orange-500/10" },
  amber: { icon: "text-amber-600 dark:text-amber-400", tile: "bg-amber-50 dark:bg-amber-500/10" },
  violet: { icon: "text-violet-600 dark:text-violet-400", tile: "bg-violet-50 dark:bg-violet-500/10" },
  fuchsia: { icon: "text-fuchsia-600 dark:text-fuchsia-400", tile: "bg-fuchsia-50 dark:bg-fuchsia-500/10" },
  cyan: { icon: "text-cyan-600 dark:text-cyan-400", tile: "bg-cyan-50 dark:bg-cyan-500/10" },
  slate: { icon: "text-slate-500 dark:text-slate-400", tile: "bg-slate-100 dark:bg-slate-500/10" },
};

type Kind = { icon: IconType; tone: Tone; label: string };

const BY_EXT: Record<string, Kind> = {
  pdf: { icon: PiFilePdfDuotone, tone: "red", label: "PDF" },
  doc: { icon: PiFileDocDuotone, tone: "blue", label: "Word" },
  docx: { icon: PiFileDocDuotone, tone: "blue", label: "Word" },
  odt: { icon: PiFileDocDuotone, tone: "blue", label: "Texte OpenDocument" },
  rtf: { icon: PiFileDocDuotone, tone: "blue", label: "RTF" },
  xls: { icon: PiFileXlsDuotone, tone: "green", label: "Excel" },
  xlsx: { icon: PiFileXlsDuotone, tone: "green", label: "Excel" },
  xlsm: { icon: PiFileXlsDuotone, tone: "green", label: "Excel" },
  ods: { icon: PiFileXlsDuotone, tone: "green", label: "Tableur" },
  csv: { icon: PiFileCsvDuotone, tone: "green", label: "CSV" },
  ppt: { icon: PiFilePptDuotone, tone: "rose", label: "PowerPoint" },
  pptx: { icon: PiFilePptDuotone, tone: "rose", label: "PowerPoint" },
  odp: { icon: PiFilePptDuotone, tone: "rose", label: "Présentation" },
  jpg: { icon: PiFileJpgDuotone, tone: "orange", label: "Image JPG" },
  jpeg: { icon: PiFileJpgDuotone, tone: "orange", label: "Image JPG" },
  png: { icon: PiFilePngDuotone, tone: "orange", label: "Image PNG" },
  svg: { icon: PiFileSvgDuotone, tone: "orange", label: "Image SVG" },
  gif: { icon: PiFileImageDuotone, tone: "orange", label: "Image GIF" },
  webp: { icon: PiFileImageDuotone, tone: "orange", label: "Image" },
  bmp: { icon: PiFileImageDuotone, tone: "orange", label: "Image" },
  heic: { icon: PiFileImageDuotone, tone: "orange", label: "Image" },
  zip: { icon: PiFileZipDuotone, tone: "amber", label: "Archive ZIP" },
  rar: { icon: PiFileArchiveDuotone, tone: "amber", label: "Archive RAR" },
  "7z": { icon: PiFileArchiveDuotone, tone: "amber", label: "Archive 7z" },
  tar: { icon: PiFileArchiveDuotone, tone: "amber", label: "Archive" },
  gz: { icon: PiFileArchiveDuotone, tone: "amber", label: "Archive" },
  mp4: { icon: PiFileVideoDuotone, tone: "violet", label: "Vidéo" },
  mov: { icon: PiFileVideoDuotone, tone: "violet", label: "Vidéo" },
  avi: { icon: PiFileVideoDuotone, tone: "violet", label: "Vidéo" },
  mkv: { icon: PiFileVideoDuotone, tone: "violet", label: "Vidéo" },
  webm: { icon: PiFileVideoDuotone, tone: "violet", label: "Vidéo" },
  mp3: { icon: PiFileAudioDuotone, tone: "fuchsia", label: "Audio" },
  wav: { icon: PiFileAudioDuotone, tone: "fuchsia", label: "Audio" },
  ogg: { icon: PiFileAudioDuotone, tone: "fuchsia", label: "Audio" },
  m4a: { icon: PiFileAudioDuotone, tone: "fuchsia", label: "Audio" },
  txt: { icon: PiFileTxtDuotone, tone: "slate", label: "Texte" },
  log: { icon: PiFileTxtDuotone, tone: "slate", label: "Texte" },
  md: { icon: PiFileMdDuotone, tone: "slate", label: "Markdown" },
  html: { icon: PiFileHtmlDuotone, tone: "cyan", label: "HTML" },
  htm: { icon: PiFileHtmlDuotone, tone: "cyan", label: "HTML" },
  sql: { icon: PiFileSqlDuotone, tone: "cyan", label: "SQL" },
};
for (const ext of ["js", "ts", "tsx", "jsx", "json", "css", "py", "java", "c", "cpp", "h", "cs", "php", "rb", "go", "sh", "bat", "xml"])
  BY_EXT[ext] = { icon: PiFileCodeDuotone, tone: "cyan", label: "Code" };

const DEFAULT: Kind = { icon: PiFileDuotone, tone: "slate", label: "Fichier" };

/** Type de fichier d'après son nom (extension), à défaut d'après son type MIME. */
export function fileKind(name?: string | null, mime?: string | null): Kind {
  const ext = name?.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  if (ext && BY_EXT[ext]) return BY_EXT[ext];
  const m = (mime || "").toLowerCase();
  if (!m) return DEFAULT;
  if (m.includes("pdf")) return BY_EXT.pdf;
  if (m.includes("wordprocessing") || m.includes("msword")) return BY_EXT.docx;
  if (m.includes("spreadsheet") || m.includes("excel")) return BY_EXT.xlsx;
  if (m.includes("csv")) return BY_EXT.csv;
  if (m.includes("presentation") || m.includes("powerpoint")) return BY_EXT.pptx;
  if (m === "image/jpeg") return BY_EXT.jpg;
  if (m === "image/png") return BY_EXT.png;
  if (m.includes("svg")) return BY_EXT.svg;
  if (m.startsWith("image/")) return BY_EXT.webp;
  if (m.startsWith("video/")) return BY_EXT.mp4;
  if (m.startsWith("audio/")) return BY_EXT.mp3;
  if (m.includes("zip") || m.includes("compressed") || m.includes("x-tar")) return BY_EXT.zip;
  if (m.startsWith("text/")) return BY_EXT.txt;
  return DEFAULT;
}

/**
 * Icône d'un fichier.
 * - variant « tile » (défaut) : pastille colorée, pour les listes de fichiers ;
 * - variant « inline » : icône seule colorée, dans un texte ou un lien.
 */
export function FileIcon({
  name,
  mime,
  size = 40,
  variant = "tile",
  className,
}: {
  name?: string | null;
  mime?: string | null;
  size?: number;
  variant?: "tile" | "inline";
  className?: string;
}) {
  const k = fileKind(name, mime);
  const tone = TONES[k.tone];
  const Icon = k.icon;
  if (variant === "inline") return <Icon aria-label={k.label} className={cn("shrink-0", tone.icon, className)} style={{ width: size, height: size }} />;
  return (
    <span
      title={k.label}
      className={cn("grid shrink-0 place-items-center rounded-xl", tone.tile, tone.icon, className)}
      style={{ width: size, height: size }}
    >
      <Icon aria-hidden style={{ width: size * 0.58, height: size * 0.58 }} />
    </span>
  );
}

/**
 * Pastille de fichier : icône colorée + nom + type (et taille), cliquable si `href`.
 * Utilisée pour les pièces jointes, réponses fichier, documents d'examen…
 */
export function FileChip({
  name,
  mime,
  href,
  sizeBytes,
  title,
  compact,
  trailing,
  className,
}: {
  name: string;
  mime?: string | null;
  href?: string | null;
  sizeBytes?: number | null;
  /** Libellé affiché à la place du nom (le nom passe en sous-titre). */
  title?: string;
  compact?: boolean;
  trailing?: React.ReactNode;
  className?: string;
}) {
  const k = fileKind(name, mime);
  const sub = [title ? name : k.label, sizeBytes ? humanSize(sizeBytes) : null].filter(Boolean).join(" · ");
  const body = (
    <>
      <FileIcon name={name} mime={mime} size={compact ? 28 : 34} />
      <span className="min-w-0 flex-1 text-left">
        <span className={cn("block truncate font-medium text-fg", compact ? "text-xs" : "text-sm")}>{title || name}</span>
        {!compact && <span className="block truncate text-xs text-muted">{sub}</span>}
      </span>
      {trailing}
    </>
  );
  const cls = cn(
    "flex max-w-full items-center gap-2.5 rounded-xl border border-line bg-surface transition",
    compact ? "px-2 py-1.5" : "px-2.5 py-2",
    href && "hover:border-brand-300 hover:bg-hover",
    className
  );
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={cls}>
      {body}
    </a>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function humanSize(n: number) {
  if (n < 1024) return `${n} o`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1).replace(".", ",")} Ko`;
  return `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`;
}
