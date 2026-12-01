import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { z, ZodError, type ZodTypeAny } from "zod";
import { ensureSchema, isDbNetworkError, sql, withDbRetry } from "./db";
import { getCurrentUser, type SessionUser } from "./auth";
import type { Role } from "./auth/jwt";
import { featureOfApi } from "./features-shared";
import { disabledFeatures } from "./features";

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

export const bad = (msg: string, details?: unknown) => new HttpError(400, msg, details);
export const forbidden = (msg = "Accès refusé") => new HttpError(403, msg);
export const notFound = (msg = "Introuvable") => new HttpError(404, msg);

type Ctx = { params: Promise<Record<string, string>> };
type Handler<U> = (req: NextRequest, ctx: { params: Record<string, string>; user: U }) => Promise<unknown>;

function pgMessage(e: { code?: string; message?: string; constraint_name?: string; detail?: string }) {
  switch (e.code) {
    case "23505":
      if (e.constraint_name?.includes("email")) return "Cet e-mail est déjà utilisé";
      if (e.constraint_name?.includes("username")) return "Ce nom d'utilisateur est déjà utilisé";
      if (e.constraint_name?.includes("matricule")) return "Ce matricule est déjà utilisé";
      if (e.constraint_name?.includes("code")) return "Ce code existe déjà";
      return "Cet élément existe déjà";
    case "23503":
      return "Élément lié introuvable ou encore utilisé ailleurs";
    case "22003":
    case "23514":
      return e.message || "Valeur hors limites";
    case "22P02":
      return "Identifiant invalide";
    default:
      return null;
  }
}

/** Les réponses de l'API ne doivent jamais être mises en cache par le navigateur. */
function noStore(res: NextResponse) {
  res.headers.set("Cache-Control", "no-store, max-age=0");
  return res;
}

function toResponse(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message, details: e.details }, { status: e.status });
  if (e instanceof ZodError) {
    const first = e.issues[0];
    return NextResponse.json(
      { error: first ? `${first.path.join(".") || "données"} : ${first.message}` : "Données invalides", details: e.issues },
      { status: 400 }
    );
  }
  const pg = e as { code?: string; cause?: { code?: string } };
  if (isDbNetworkError(e)) {
    console.error("[api] base de données injoignable :", pg?.code || pg?.cause?.code);
    return NextResponse.json({ error: "Connexion lente ou instable. Réessayez dans un instant." }, { status: 503, headers: { "Retry-After": "3" } });
  }
  if (pg?.code) {
    const msg = pgMessage(e as never);
    if (msg) return NextResponse.json({ error: msg }, { status: 400 });
  }
  console.error("[api]", e);
  return NextResponse.json({ error: "Erreur serveur inattendue" }, { status: 500 });
}

/** Route publique (sans authentification). */
export function publicRoute(fn: Handler<null>) {
  return async (req: NextRequest, ctx: Ctx) => {
    try {
      await ensureSchema();
      const out = await fn(req, { params: (await ctx?.params) ?? {}, user: null });
      return out instanceof Response ? out : noStore(NextResponse.json(out ?? { ok: true }));
    } catch (e) {
      return toResponse(e);
    }
  };
}

/** Route authentifiée, avec filtrage optionnel par rôle. L'admin a accès à tout. */
export function route(fn: Handler<SessionUser>, roles?: Role[]) {
  return async (req: NextRequest, ctx: Ctx) => {
    try {
      await ensureSchema();
      const user = await getCurrentUser();
      if (!user) throw new HttpError(401, "Session expirée, veuillez vous reconnecter");
      if (user.must_change_password && !req.nextUrl.pathname.startsWith("/api/me/password") && !req.nextUrl.pathname.startsWith("/api/auth"))
        throw new HttpError(403, "Vous devez d'abord changer votre mot de passe");
      if (roles && user.role !== "admin" && !roles.includes(user.role)) throw forbidden();
      // Fonctionnalité désactivée par l'administrateur pour ce rôle / cet utilisateur
      if (user.role !== "admin") {
        const feat = featureOfApi(req.nextUrl.pathname);
        if (feat && (await disabledFeatures(user)).includes(feat)) throw new HttpError(403, "Cette fonctionnalité est désactivée");
      }
      const params = (await ctx?.params) ?? {};
      // Lecture : relancée automatiquement après une coupure passagère vers la base
      const run = () => fn(req, { params, user });
      const out = req.method === "GET" ? await withDbRetry(run) : await run();
      return out instanceof Response ? out : noStore(NextResponse.json(out ?? { ok: true }));
    } catch (e) {
      return toResponse(e);
    }
  };
}

export async function body<T extends ZodTypeAny>(req: Request, schema: T): Promise<z.infer<T>> {
  let data: unknown;
  try {
    data = await req.json();
  } catch {
    throw bad("Corps de requête JSON invalide");
  }
  return schema.parse(data);
}

export const isStaff = (u: SessionUser) => u.role === "admin" || u.role === "teacher";

/** L'utilisateur peut-il gérer ce cours ? (admin, ou enseignant titulaire du cours) */
export async function canManageCourse(user: SessionUser, courseId: string) {
  if (user.role === "admin") return true;
  if (user.role !== "teacher") return false;
  const r = await sql`select 1 from course_teachers where course_id = ${courseId} and user_id = ${user.id}`;
  return r.length > 0;
}

export async function assertCourse(user: SessionUser, courseId: string) {
  if (!(await canManageCourse(user, courseId))) throw forbidden("Vous ne gérez pas ce cours");
}

/** Cours accessibles en gestion pour l'utilisateur (null = tous). */
export async function managedCourseIds(user: SessionUser): Promise<string[] | null> {
  if (user.role === "admin") return null;
  const r = await sql`select course_id from course_teachers where user_id = ${user.id}`;
  return r.map((x) => x.course_id as string);
}

export const uuid = z.string().uuid();
export const optionalDate = z
  .union([z.string(), z.null()])
  .optional()
  .transform((v) => (v ? new Date(v) : null));

export function searchParams(req: NextRequest) {
  return req.nextUrl.searchParams;
}

/** Retire les clés `undefined` (pour sql(objet) : insert/update dynamiques). */
export function defined<T extends Record<string, unknown>>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}
