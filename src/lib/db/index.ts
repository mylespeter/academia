import "server-only";
import postgres from "postgres";
import bcrypt from "bcryptjs";
import { SCHEMA_SQL, SCHEMA_VERSION, SEED_ADMIN } from "./schema";
import { ensureBuckets } from "../storage";

type Sql = ReturnType<typeof postgres>;

const g = globalThis as unknown as { __sql?: Sql; __schemaReady?: Promise<void> };

function createSql(): Sql {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL manquant : ajoutez la chaîne de connexion Supabase dans .env.local");
  const isLocal = /localhost|127\.0\.0\.1/.test(url);
  const serverless = Boolean(process.env.VERCEL);
  if (serverless && /pooler\.supabase\.com:5432/.test(url)) {
    console.warn(
      "[db] Vercel : DATABASE_URL utilise le « Session pooler » (port 5432), limité en connexions. " +
        "Utilisez le « Transaction pooler » (port 6543) de Supabase pour éviter l'erreur « max clients reached »."
    );
  }
  return postgres(url, {
    ssl: isLocal ? false : "require",
    // Serverless : chaque instance garde très peu de connexions (le pooler Supabase mutualise)
    max: Number(process.env.DB_POOL_MAX || (serverless ? 5 : 8)),
    // Connexion conservée 60 s entre deux requêtes : pas de reconnexion (TLS + pooler) à chaque clic
    idle_timeout: 60,
    max_lifetime: 60 * 10,
    // Coupure : on abandonne vite (puis nouvel essai) plutôt que de bloquer la requête 30 s
    connect_timeout: serverless ? 8 : 10,
    prepare: false, // compatible avec le pooler transactionnel de Supabase (port 6543)
    transform: { undefined: null },
    types: {
      // numeric → number (au lieu de string)
      numeric: {
        to: 1700,
        from: [1700],
        serialize: (x: number) => String(x),
        parse: (x: string) => Number(x),
      },
    },
    onnotice: () => {},
  });
}

const NET_CODES = new Set(["ENOTFOUND", "ECONNREFUSED", "ETIMEDOUT", "ECONNRESET", "EAI_AGAIN", "CONNECT_TIMEOUT", "CONNECTION_CLOSED", "CONNECTION_ENDED", "CONNECTION_DESTROYED", "EPIPE"]);

/** Erreur de réseau entre le serveur et la base (et non une erreur SQL). */
export function isDbNetworkError(e: unknown) {
  const x = e as { code?: string; cause?: { code?: string }; message?: string };
  const code = x?.code || x?.cause?.code;
  return Boolean((code && NET_CODES.has(code)) || /CONNECT_TIMEOUT|ECONNRESET|ETIMEDOUT/.test(x?.message || ""));
}

/**
 * Relance une opération SANS effet de bord (lecture) après une coupure réseau passagère vers la base.
 * Ne pas utiliser pour une écriture : elle pourrait avoir été faite avant la coupure.
 */
export async function withDbRetry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= tries || !isDbNetworkError(e)) throw e;
      console.warn(`[db] coupure réseau vers la base (${(e as { code?: string }).code ?? "?"}), nouvel essai ${i}/${tries - 1}`);
      await new Promise((r) => setTimeout(r, 300 * i));
    }
  }
}

/** Connexion créée au premier usage (et non à l'import : le build Vercel n'a pas besoin de la base). */
function getSql(): Sql {
  return g.__sql ?? (g.__sql = createSql());
}

export const sql: Sql = new Proxy(function () {} as unknown as Sql, {
  apply: (_t, _this, args) => (getSql() as unknown as (...a: unknown[]) => unknown)(...args),
  get: (_t, prop) => {
    const real = getSql() as unknown as Record<string | symbol, unknown>;
    const v = real[prop];
    return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(real) : v;
  },
}) as Sql;

async function runSchema() {
  const current = await sql`select to_regclass('public.app_meta') as t`;
  if (current[0]?.t) {
    const v = await sql`select value from app_meta where key = 'schema_version'`;
    if (v[0] && Number(v[0].value) >= SCHEMA_VERSION) {
      await seedAdmin();
      return;
    }
  }
  await sql.begin(async (tx) => {
    // Verrou transactionnel : empêche deux instances d'exécuter le schéma en même temps
    await tx`select pg_advisory_xact_lock(87214531)`;
    await tx.unsafe(SCHEMA_SQL);
    await tx`
      insert into app_meta (key, value) values ('schema_version', ${String(SCHEMA_VERSION)})
      on conflict (key) do update set value = excluded.value, updated_at = now()`;
  });
  await seedAdmin();
  await ensureBuckets().catch((e) => console.warn("[storage] buckets:", e?.message || e));
  console.log(`[db] schéma v${SCHEMA_VERSION} prêt`);
}

/* ───────────── Mots de passe : calculés DANS Postgres (pgcrypto), pas sur Vercel ─────────────
 * bcrypt est volontairement lent (≈ 100–250 ms de CPU par calcul). Sur Vercel (plan Hobby,
 * 4 h de CPU actif / mois), chaque connexion en consommait. Avec pgcrypto, le calcul se fait
 * dans Supabase : pour Vercel ce n'est qu'une attente réseau, non facturée en CPU.
 * Repli automatique sur bcryptjs si pgcrypto n'est pas installé.
 */
const BF_COST = 10;
/** Empreinte factice (temps de réponse constant quand l'identifiant n'existe pas). */
const DUMMY_HASH = "$2a$10$CwTycUXWue0Thq9StjUM0uJ8DPLKVbmh2rOr/fBA7iwNQUj3vd4lm";
let cryptSchema: string | null | undefined;

async function pgcrypto(): Promise<string | null> {
  if (cryptSchema !== undefined) return cryptSchema;
  try {
    const r = await sql`
      select n.nspname as schema from pg_extension e join pg_namespace n on n.oid = e.extnamespace
      where e.extname = 'pgcrypto'`;
    cryptSchema = (r[0]?.schema as string | undefined) ?? null;
  } catch {
    cryptSchema = null;
  }
  if (!cryptSchema) console.warn("[auth] pgcrypto absent : hachage des mots de passe sur le serveur (bcryptjs)");
  return cryptSchema;
}

/** Hache un mot de passe (bcrypt, coût 10). */
export async function hashPasswordDb(pw: string): Promise<string> {
  const schema = await pgcrypto();
  if (schema) {
    const [r] = await sql`select ${sql(schema)}.crypt(${pw}, ${sql(schema)}.gen_salt('bf', ${BF_COST}::int)) as h`;
    return r.h as string;
  }
  return bcrypt.hash(pw, BF_COST);
}

/** Vérifie un mot de passe. Compatible avec les empreintes déjà créées par bcryptjs ($2a$ / $2b$ / $2y$). */
export async function verifyPasswordDb(pw: string, hash: string | null | undefined): Promise<boolean> {
  const h = hash && /^\$2[abxy]\$\d\d\$/.test(hash) ? hash : DUMMY_HASH;
  const schema = await pgcrypto();
  let ok: boolean;
  if (schema) {
    // pgcrypto ne connaît que le préfixe $2a$ : même algorithme, on normalise
    const normalized = "$2a$" + h.slice(4);
    const [r] = await sql`select ${sql(schema)}.crypt(${pw}, ${normalized}) = ${normalized} as ok`;
    ok = Boolean(r?.ok);
  } else {
    ok = await bcrypt.compare(pw, h);
  }
  return ok && h !== DUMMY_HASH;
}

async function seedAdmin() {
  const exists = await sql`
    select 1 from users where lower(email) = lower(${SEED_ADMIN.email}) or lower(username) = lower(${SEED_ADMIN.username}) limit 1`;
  if (exists.length) return;
  const hash = await hashPasswordDb(SEED_ADMIN.password);
  await sql`
    insert into users (username, matricule, email, password_hash, first_name, last_name, role, title)
    values (${SEED_ADMIN.username}, ${SEED_ADMIN.matricule}, ${SEED_ADMIN.email}, ${hash},
            ${SEED_ADMIN.first_name}, ${SEED_ADMIN.last_name}, 'admin', 'Administrateur')
    on conflict do nothing`;
  console.log(`[db] compte admin créé : ${SEED_ADMIN.email}`);
}

/** À appeler avant toute requête : crée/migre le schéma une seule fois par processus. */
export function ensureSchema(): Promise<void> {
  if (!g.__schemaReady) {
    g.__schemaReady = withDbRetry(runSchema).catch((e) => {
      g.__schemaReady = undefined;
      throw e;
    });
  }
  return g.__schemaReady;
}

export async function logActivity(actorId: string | null, action: string, entity?: string, entityId?: string, meta?: unknown) {
  try {
    await sql`insert into activity_log (actor_id, action, entity, entity_id, meta)
              values (${actorId}, ${action}, ${entity ?? null}, ${entityId ?? null}, ${meta ? sql.json(meta as never) : null})`;
  } catch {
    /* le journal ne doit jamais bloquer une action */
  }
}

const settingsCache = new Map<string, { at: number; value: unknown }>();
/** Paramètres (nom de l'école, année…) : gardés 60 s en mémoire, vidés à chaque modification. */
export async function getSetting<T = Record<string, unknown>>(key: string): Promise<T> {
  const c = settingsCache.get(key);
  if (c && Date.now() - c.at < 60_000) return c.value as T;
  const r = await sql`select value from settings where key = ${key}`;
  const value = (r[0]?.value ?? {}) as T;
  settingsCache.set(key, { at: Date.now(), value });
  return value;
}
export const forgetSetting = (key?: string) => (key ? settingsCache.delete(key) : settingsCache.clear());
