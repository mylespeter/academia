import { route, bad } from "@/lib/api";
import { readForm } from "@/lib/upload-server";
import { sql, getSetting } from "@/lib/db";
import { readSheet, autoMap, norm } from "@/lib/excel";

const USER_IMPORT_FIELDS: Record<string, string[]> = {
  matricule: ["matricule", "mat", "numero matricule", "n matricule", "num matricule", "id etudiant", "code"],
  last_name: ["nom", "last name", "nom de famille", "surname"],
  middle_name: ["postnom", "post nom", "post-nom", "middle name"],
  first_name: ["prenom", "first name", "prenoms"],
  full_name: ["nom complet", "noms", "nom et postnom", "nom postnom prenom", "full name", "etudiant", "nom de l etudiant"],
  email: ["email", "e mail", "mail", "courriel", "adresse email", "adresse e mail"],
  username: ["username", "nom d utilisateur", "utilisateur", "login", "identifiant"],
  role: ["role", "profil", "type"],
  promotion: ["promotion", "promo", "classe", "niveau", "auditoire"],
  department: ["departement", "faculte", "filiere", "section", "option"],
  gender: ["sexe", "genre", "gender"],
  phone: ["telephone", "tel", "phone", "gsm", "contact"],
  title: ["titre", "grade"],
};

/** Étape 1 : analyse du fichier → aperçu avec validation ligne par ligne. */
export const POST = route(async (req, { user }) => {
  const form = await readForm(req, user);
  const file = form.get("file");
  if (!(file instanceof File)) throw bad("Aucun fichier reçu");
  if (file.size > 10 * 1024 * 1024) throw bad("Fichier trop volumineux (max. 10 Mo)");
  const { headers, rows } = await readSheet(file, { headerHints: ["nom", "matricule", "email", "prenom"] });
  const mapping = autoMap(headers, USER_IMPORT_FIELDS);
  const school = await getSetting<{ email_domain?: string }>("school");

  const existing = await sql`select id, lower(username) as username, lower(email) as email, lower(matricule) as matricule from users`;
  const byMat = new Map(existing.filter((e) => e.matricule).map((e) => [e.matricule, e.id]));
  const byEmail = new Map(existing.filter((e) => e.email).map((e) => [e.email, e.id]));

  return {
    filename: file.name,
    headers,
    mapping,
    email_domain: school.email_domain || "",
    existing: { matricules: Object.fromEntries(byMat), emails: Object.fromEntries(byEmail) },
    rows: rows.slice(0, 5000).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === null ? null : String(v)]))),
    normalized_headers: headers.map(norm),
  };
}, ["admin"]);

/** Envoi + traitement de fichiers : délai étendu (Vercel). */
export const maxDuration = 60;
