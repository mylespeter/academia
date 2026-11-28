import { route } from "@/lib/api";
import { studentProfile } from "@/lib/students";

/** Fiche d'un étudiant : cotes, tests, historique (limités aux cours de l'enseignant ; tout pour l'admin). */
export const GET = route(async (_req, { params, user }) => {
  return studentProfile(user, params.id);
}, ["teacher"]);
