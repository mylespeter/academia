import { route } from "@/lib/api";
import { disabledFeatures } from "@/lib/features";

/** Fonctionnalités désactivées pour l'utilisateur connecté. */
export const GET = route(async (_req, { user }) => ({ disabled: await disabledFeatures(user) }));
