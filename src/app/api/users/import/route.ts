import { z } from "zod";
import { route, body } from "@/lib/api";
import { sql, getSetting } from "@/lib/db";
import { autoMap, norm } from "@/lib/xlsx";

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

/**
 * Étape 1 : analyse. Le fichier est lu dans le NAVIGATEUR ; le serveur ne reçoit que
 * les en-têtes de colonnes et renvoie l'association automatique + les comptes existants
 * (travail de base de données uniquement : pas de calcul Excel sur Vercel).
 */
export const POST = route(async (req) => {
  const d = await body(req, z.object({ filename: z.string().max(300), headers: z.array(z.string().max(300)).max(300) }));
  const mapping = autoMap(d.headers, USER_IMPORT_FIELDS);
  const school = await getSetting<{ email_domain?: string }>("school");

  const existing = await sql`select id, lower(username) as username, lower(email) as email, lower(matricule) as matricule from users`;
  const byMat = new Map(existing.filter((e) => e.matricule).map((e) => [e.matricule, e.id]));
  const byEmail = new Map(existing.filter((e) => e.email).map((e) => [e.email, e.id]));

  return {
    filename: d.filename,
    headers: d.headers,
    mapping,
    email_domain: school.email_domain || "",
    existing: { matricules: Object.fromEntries(byMat), emails: Object.fromEntries(byEmail) },
    normalized_headers: d.headers.map(norm),
  };
}, ["admin"]);
