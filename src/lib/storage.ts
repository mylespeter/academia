import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const BUCKET_PUBLIC = "avatars"; // photos de profil (lecture publique)
export const BUCKET_PRIVATE = "files"; // documents, pièces jointes, captures caméra (URL signées)

let admin: SupabaseClient | null = null;

export function storageEnabled() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function client(): SupabaseClient {
  if (!storageEnabled()) throw new Error("Stockage indisponible : NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY manquants");
  if (!admin) {
    admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return admin;
}

export async function ensureBuckets() {
  if (!storageEnabled()) return;
  const s = client().storage;
  const { data } = await s.listBuckets();
  const names = new Set((data || []).map((b) => b.name));
  if (!names.has(BUCKET_PUBLIC)) await s.createBucket(BUCKET_PUBLIC, { public: true, fileSizeLimit: 5 * 1024 * 1024 });
  if (!names.has(BUCKET_PRIVATE)) await s.createBucket(BUCKET_PRIVATE, { public: false, fileSizeLimit: 50 * 1024 * 1024 });
}

export function safeFileName(name: string) {
  const base = name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "-");
  return base.slice(-120) || "fichier";
}

export async function uploadFile(bucket: string, path: string, file: Blob | ArrayBuffer | Buffer, contentType?: string) {
  // Fichier déjà dans le stockage : déplacement interne (aucun octet ne passe par le serveur)
  if (file instanceof StagedFile) {
    const s = client().storage;
    if (bucket === BUCKET_PRIVATE) {
      await s.from(BUCKET_PRIVATE).remove([path]).catch(() => {});
      const { error } = await s.from(BUCKET_PRIVATE).move(file.stagedPath, path);
      if (error) throw new Error(`Échec de l'enregistrement du fichier : ${error.message}`);
      return path;
    }
    // Autre bucket (photos de profil, ≤ 5 Mo) : copie
    const buf = await file.arrayBuffer();
    const { error } = await s.from(bucket).upload(path, buf, { contentType: contentType || file.type, upsert: true });
    if (error) throw new Error(`Échec de l'envoi du fichier : ${error.message}`);
    return path;
  }
  const { error } = await client().storage.from(bucket).upload(path, file, { contentType, upsert: true });
  if (error) throw new Error(`Échec de l'envoi du fichier : ${error.message}`);
  return path;
}

export async function removeFiles(bucket: string, paths: string[]) {
  if (!paths.length || !storageEnabled()) return;
  await client().storage.from(bucket).remove(paths);
}

export async function signedUrl(path: string, seconds = 120, download?: string) {
  const { data, error } = await client()
    .storage.from(BUCKET_PRIVATE)
    .createSignedUrl(path, seconds, download ? { download } : undefined);
  if (error || !data) throw new Error("Fichier introuvable");
  return data.signedUrl;
}

export function publicUrl(path?: string | null) {
  if (!path) return null;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${BUCKET_PUBLIC}/${path}`;
}

/* ───────────── Envoi direct navigateur → Supabase (contourne la limite de 4,5 Mo de Vercel) ─────────────
 * 1. le navigateur demande une URL d'envoi signée (/api/uploads/sign) ;
 * 2. il envoie le fichier directement au stockage, dans « incoming/<id utilisateur>/… » ;
 * 3. il appelle la route métier en indiquant le chemin (champ « <nom>__staged ») ;
 * 4. la route lit le fichier via readForm(), qui le récupère puis le supprime de la zone d'attente.
 */
export const STAGING_PREFIX = "incoming";
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export async function createStagedUpload(userId: string, name: string) {
  const path = `${STAGING_PREFIX}/${userId}/${crypto.randomUUID()}/${safeFileName(name)}`;
  const { data, error } = await client().storage.from(BUCKET_PRIVATE).createSignedUploadUrl(path);
  if (error || !data) throw new Error(`Envoi impossible : ${error?.message ?? "URL signée indisponible"}`);
  return { path, url: data.signedUrl };
}

/**
 * Fichier déjà déposé dans le stockage par le navigateur (zone d'attente).
 * Se comporte comme un File, mais son contenu n'est téléchargé que si une route le lit
 * (ex. import Excel). Passé à uploadFile(), il est simplement déplacé dans Supabase :
 * les octets ne transitent jamais par le serveur (Vercel).
 */
export class StagedFile extends File {
  readonly stagedPath: string;
  constructor(stagedPath: string, name: string, type: string, realSize: number) {
    super([], name, { type: type || "application/octet-stream" });
    this.stagedPath = stagedPath;
    // Taille réelle du fichier déposé (le contenu n'est pas chargé en mémoire)
    Object.defineProperty(this, "size", { value: realSize, enumerable: true });
  }
  override async arrayBuffer() {
    const { data, error } = await client().storage.from(BUCKET_PRIVATE).download(this.stagedPath);
    if (error || !data) throw new Error("Fichier envoyé introuvable, réessayez");
    client().storage.from(BUCKET_PRIVATE).remove([this.stagedPath]).catch(() => {});
    return data.arrayBuffer();
  }
}

/** Référence vers un fichier déposé par CET utilisateur (contrôle du chemin). */
export function takeStagedFile(userId: string, staged: { path: string; name: string; type?: string; size?: number }) {
  if (!staged.path.startsWith(`${STAGING_PREFIX}/${userId}/`) || staged.path.includes("..")) throw new Error("Fichier non autorisé");
  return new StagedFile(staged.path, staged.name || "fichier", staged.type || "", Math.max(0, Number(staged.size) || 0));
}
