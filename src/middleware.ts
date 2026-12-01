import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession, homeFor, type Role } from "@/lib/auth/jwt";

const PUBLIC_PAGES = ["/login", "/forgot-password", "/reset-password"];
const PUBLIC_API = ["/api/auth/login", "/api/auth/forgot", "/api/auth/reset", "/api/auth/logout"];

/** Règles d'accès par préfixe de route (l'admin a toujours accès). */
const RULES: { prefix: string; roles: Role[] }[] = [
  { prefix: "/dashboard/users", roles: ["admin"] },
  { prefix: "/dashboard/settings", roles: ["admin"] },
  { prefix: "/dashboard/features", roles: ["admin"] },
  { prefix: "/dashboard/apps", roles: ["admin"] },
  { prefix: "/dashboard", roles: ["admin", "teacher"] },
  { prefix: "/student", roles: ["admin", "student"] },
  { prefix: "/take", roles: ["admin", "student"] },
];

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const claims = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);

  if (PUBLIC_API.some((p) => pathname.startsWith(p))) return NextResponse.next();

  if (PUBLIC_PAGES.some((p) => pathname.startsWith(p))) {
    if (claims && pathname.startsWith("/login")) return NextResponse.redirect(new URL(homeFor(claims.role), req.url));
    return NextResponse.next();
  }

  if (!claims) {
    if (isApi) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    const res = NextResponse.redirect(url);
    res.cookies.delete(SESSION_COOKIE);
    return res;
  }

  // Changement de mot de passe obligatoire (premier login après import, réinitialisation admin…)
  if (claims.mcp && !pathname.startsWith("/change-password") && !pathname.startsWith("/api/me/password") && !pathname.startsWith("/api/auth")) {
    if (isApi) return NextResponse.json({ error: "Vous devez d'abord changer votre mot de passe" }, { status: 403 });
    return NextResponse.redirect(new URL("/change-password", req.url));
  }

  if (pathname === "/") return NextResponse.redirect(new URL(homeFor(claims.role), req.url));

  if (!isApi) {
    const rule = RULES.find((r) => pathname === r.prefix || pathname.startsWith(r.prefix + "/"));
    if (rule && claims.role !== "admin" && !rule.roles.includes(claims.role)) {
      return NextResponse.redirect(new URL(homeFor(claims.role), req.url));
    }
  }

  const res = NextResponse.next();
  res.headers.set("x-user-role", claims.role);
  return res;
}

export const config = {
  // Les routes /api sont exclues : elles vérifient elles-mêmes la session (lib/api.ts → route()),
  // ce qui évite aussi la limite de taille de corps imposée par le middleware (envois de fichiers).
  // Fichiers statiques exclus : le middleware compte dans le quota « Active CPU » de Vercel
  matcher: ["/((?!api/|_next/static|_next/image|brand/|favicon.ico|icon.svg|sw.js|manifest.webmanifest|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|txt|xml|json|woff2?|ttf|map)$).*)"],
};
