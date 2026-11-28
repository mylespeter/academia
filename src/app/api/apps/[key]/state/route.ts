import { route, bad } from "@/lib/api";
import { sql } from "@/lib/db";
import { assertAppAccess } from "@/lib/apps-server";

const MAX_BYTES = 1_000_000;

/** État sauvegardé de l'application pour l'utilisateur (ex. fichiers de l'invite de commandes). */
export const GET = route(async (_req, { params, user }) => {
  await assertAppAccess(user, params.key);
  const [r] = await sql`select data, updated_at from app_state where user_id = ${user.id} and app_key = ${params.key}`;
  return { data: r?.data ?? null, updated_at: r?.updated_at ?? null };
});

export const PUT = route(async (req, { params, user }) => {
  await assertAppAccess(user, params.key);
  const text = await req.text();
  if (text.length > MAX_BYTES) throw bad("Données trop volumineuses (1 Mo maximum)");
  let data: unknown;
  try {
    data = JSON.parse(text)?.data;
  } catch {
    throw bad("JSON invalide");
  }
  if (data === undefined) throw bad("Champ « data » requis");
  await sql`
    insert into app_state (user_id, app_key, data, updated_at) values (${user.id}, ${params.key}, ${sql.json(data as never)}, now())
    on conflict (user_id, app_key) do update set data = excluded.data, updated_at = now()`;
  return { ok: true, saved_at: new Date().toISOString() };
});
