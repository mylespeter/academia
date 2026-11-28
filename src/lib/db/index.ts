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
    max: Number(process.env.DB_POOL_MAX || (serverless ? 3 : 8)),
    idle_timeout: serverless ? 10 : 20,
    max_lifetime: 60 * 10,
    connect_timeout: 15,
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

async function seedAdmin() {
  const exists = await sql`
    select 1 from users where lower(email) = lower(${SEED_ADMIN.email}) or lower(username) = lower(${SEED_ADMIN.username}) limit 1`;
  if (exists.length) return;
  const hash = await bcrypt.hash(SEED_ADMIN.password, 11);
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
    g.__schemaReady = runSchema().catch((e) => {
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

export async function getSetting<T = Record<string, unknown>>(key: string): Promise<T> {
  const r = await sql`select value from settings where key = ${key}`;
  return (r[0]?.value ?? {}) as T;
}
