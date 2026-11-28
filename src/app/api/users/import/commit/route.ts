import { z } from "zod";
import { route, body, bad } from "@/lib/api";
import { sql, logActivity } from "@/lib/db";
import { hashPassword, passwordIssues } from "@/lib/auth";
import { uniqueUsername } from "@/lib/users";
import { emit } from "@/lib/realtime-server";
import { notify } from "@/lib/notify";

const Row = z.object({
  matricule: z.string().max(40).nullable().optional(),
  first_name: z.string().max(80).default(""),
  middle_name: z.string().max(80).default(""),
  last_name: z.string().max(80).default(""),
  email: z.string().max(200).nullable().optional(),
  username: z.string().max(60).nullable().optional(),
  role: z.enum(["admin", "teacher", "student"]).nullable().optional(),
  promotion: z.string().max(80).nullable().optional(),
  department: z.string().max(120).nullable().optional(),
  gender: z.enum(["M", "F"]).nullable().optional(),
  phone: z.string().max(40).nullable().optional(),
  title: z.string().max(80).nullable().optional(),
});

/** Étape 2 : création / mise à jour des comptes sélectionnés. */
export const POST = route(async (req, { user }) => {
  const d = await body(
    req,
    z.object({
      rows: z.array(Row).min(1).max(5000),
      default_password: z.string().max(200),
      must_change_password: z.boolean().default(true),
      default_role: z.enum(["admin", "teacher", "student"]).default("student"),
      update_existing: z.boolean().default(false),
      course_ids: z.array(z.string().uuid()).default([]),
      promotion: z.string().max(80).nullable().optional(),
      /** Import envoyé par lots : seul le dernier lot notifie, avec les totaux cumulés. */
      final: z.boolean().default(true),
      totals: z.object({ created: z.number(), updated: z.number() }).optional(),
    })
  );
  const issue = passwordIssues(d.default_password);
  if (issue) throw bad(`Mot de passe par défaut : ${issue}`);
  const hash = await hashPassword(d.default_password);

  const existing = await sql`select id, lower(username) as username, lower(email) as email, lower(matricule) as matricule from users`;
  const byMat = new Map(existing.filter((e) => e.matricule).map((e) => [e.matricule as string, e.id as string]));
  const byEmail = new Map(existing.filter((e) => e.email).map((e) => [e.email as string, e.id as string]));
  const takenUsernames = new Set<string>(existing.map((e) => e.username as string));

  const results: { index: number; status: "created" | "updated" | "skipped" | "error"; message?: string; username?: string }[] = [];
  const touched: string[] = [];

  for (let i = 0; i < d.rows.length; i++) {
    const r = d.rows[i];
    const email = r.email?.trim().toLowerCase() || null;
    const mat = r.matricule?.trim() || null;
    try {
      if (!r.last_name && !r.first_name) throw new Error("Nom manquant");
      if (email && !z.string().email().safeParse(email).success) throw new Error("E-mail invalide");
      const existingId = (mat && byMat.get(mat.toLowerCase())) || (email && byEmail.get(email)) || null;
      const role = r.role || d.default_role;
      const fields = {
        first_name: r.first_name.trim(),
        middle_name: r.middle_name.trim(),
        last_name: r.last_name.trim(),
        matricule: mat,
        email,
        role,
        promotion: r.promotion || d.promotion || null,
        department: r.department || null,
        gender: r.gender || null,
        phone: r.phone || null,
        title: r.title || null,
      };
      let id: string;
      if (existingId) {
        if (!d.update_existing) {
          results.push({ index: i, status: "skipped", message: "Compte déjà existant" });
          continue;
        }
        await sql`update users set ${sql(fields)} where id = ${existingId}`;
        id = existingId;
        results.push({ index: i, status: "updated" });
      } else {
        const base = r.username?.trim() || (email ? email.split("@")[0] : `${r.first_name}.${r.last_name}`);
        const username = await uniqueUsername(base, takenUsernames);
        takenUsernames.add(username);
        const [u] = await sql`
          insert into users ${sql({ ...fields, username, password_hash: hash, must_change_password: d.must_change_password, created_by: user.id })}
          returning id`;
        id = u.id;
        if (mat) byMat.set(mat.toLowerCase(), id);
        if (email) byEmail.set(email, id);
        results.push({ index: i, status: "created", username });
      }
      touched.push(id);
      if (d.course_ids.length) {
        const table = role === "student" ? "enrollments" : "course_teachers";
        const col = role === "student" ? "student_id" : "user_id";
        await sql`insert into ${sql(table)} ${sql(d.course_ids.map((c) => ({ course_id: c, [col]: id })))} on conflict do nothing`;
      }
    } catch (e) {
      const err = e as { code?: string; message: string; constraint_name?: string };
      const msg =
        err.code === "23505"
          ? err.constraint_name?.includes("email")
            ? "E-mail déjà utilisé"
            : err.constraint_name?.includes("matricule")
              ? "Matricule déjà utilisé"
              : "Doublon"
          : err.message;
      results.push({ index: i, status: "error", message: msg });
    }
  }
  const created = results.filter((r) => r.status === "created").length;
  const updated = results.filter((r) => r.status === "updated").length;
  await logActivity(user.id, "users_import", "user", undefined, { created, updated, total: d.rows.length });
  await emit({ scope: "users", ids: touched.slice(0, 200) });
  if (d.final) {
    const c = (d.totals?.created ?? 0) + created;
    const u = (d.totals?.updated ?? 0) + updated;
    if (c || u) await notify([user.id], { title: "Import terminé", body: `${c} compte(s) créé(s), ${u} mis à jour`, link: "/dashboard/users" });
  }
  return { created, updated, skipped: results.filter((r) => r.status === "skipped").length, errors: results.filter((r) => r.status === "error").length, results };
}, ["admin"]);

/** Traitement potentiellement long : délai étendu (Vercel). */
export const maxDuration = 60;
