import { SignJWT, jwtVerify } from "jose";

/** Fichier compatible Edge (utilisé par le middleware). */
export const SESSION_COOKIE = "acad_session";
export const SESSION_DAYS = 7;

export type Role = "admin" | "teacher" | "student";

export interface SessionClaims {
  sub: string; // user id
  sid: string; // session id
  role: Role;
  name: string;
  mcp?: boolean; // must change password
}

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) {
    if (process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET doit contenir au moins 32 caractères");
    return new TextEncoder().encode("dev-only-insecure-secret-please-change-me-0123456789");
  }
  return new TextEncoder().encode(s);
}

export async function signSession(claims: SessionClaims) {
  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secret());
}

export async function verifySession(token?: string | null): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (!payload.sub || !payload.sid) return null;
    return payload as unknown as SessionClaims;
  } catch {
    return null;
  }
}

export function homeFor(role: Role) {
  return role === "student" ? "/student" : "/dashboard";
}
