import "server-only";
import { z } from "zod";
import { sql, getSetting } from "./db";
import { normalize } from "./utils";
import { bad } from "./api";

const opt = (max: number) =>
  z
    .string()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v === null || v.trim() === "" ? null : v.trim()));

export const userFields = {
  username: z.string().trim().min(2).max(60).regex(/^[a-zA-Z0-9._@-]+$/, "lettres, chiffres, . _ - @ uniquement").optional(),
  matricule: opt(40),
  email: z
    .string()
    .trim()
    .max(200)
    .nullable()
    .optional()
    .transform((v) => (v ? v.toLowerCase() : v === undefined ? undefined : null))
    .refine((v) => !v || z.string().email().safeParse(v).success, "e-mail invalide"),
  first_name: z.string().trim().max(80).optional(),
  middle_name: z.string().trim().max(80).optional(),
  last_name: z.string().trim().max(80).optional(),
  gender: z.enum(["M", "F"]).nullable().optional(),
  phone: opt(40),
  birth_date: opt(20),
  address: opt(300),
  role: z.enum(["admin", "teacher", "student"]).optional(),
  title: opt(80),
  promotion: opt(80),
  department: opt(120),
  is_active: z.boolean().optional(),
  must_change_password: z.boolean().optional(),
};

export async function checkEmailDomain(email?: string | null) {
  if (!email) return;
  const school = await getSetting<{ email_domain?: string }>("school");
  const domains = (school.email_domain || "")
    .split(/[,\s]+/)
    .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);
  if (domains.length && !domains.some((d) => email.toLowerCase().endsWith("@" + d))) {
    throw bad(`L'e-mail doit appartenir au domaine de l'école (${domains.map((d) => "@" + d).join(", ")})`);
  }
}

/** Génère un nom d'utilisateur unique (ex. "jean.kabila", "jean.kabila2"). */
export async function uniqueUsername(base: string, taken: Set<string> = new Set()) {
  const clean =
    normalize(base)
      .replace(/[^a-z0-9.]+/g, ".")
      .replace(/\.+/g, ".")
      .replace(/^\.|\.$/g, "")
      .slice(0, 40) || "user";
  const rows = await sql`select lower(username) as u from users where lower(username) like ${clean + "%"}`;
  const all = new Set([...rows.map((r) => r.u as string), ...taken]);
  if (!all.has(clean)) return clean;
  let i = 2;
  while (all.has(`${clean}${i}`)) i++;
  return `${clean}${i}`;
}

export const userColumns = () => sql`
  u.id, u.username, u.matricule, u.email, u.first_name, u.middle_name, u.last_name, u.full_name, u.gender, u.phone,
  u.birth_date, u.address, u.role, u.title, u.promotion, u.department, u.avatar_path, u.is_active, u.must_change_password,
  u.last_login_at, u.last_seen_at, u.created_at, u.updated_at`;
