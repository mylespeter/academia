import { route } from "@/lib/api";
import { appsForUser } from "@/lib/apps-server";

/** Applications accessibles à l'utilisateur connecté. */
export const GET = route(async (_req, { user }) => appsForUser(user));
