import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getSetting } from "@/lib/db";
import { disabledFeatures } from "@/lib/features";
import { AppShell } from "@/components/shell/app-shell";
import { RealtimeProvider } from "@/components/realtime-provider";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Session et paramètres de l'école en parallèle (un aller-retour vers la base au lieu de deux)
  const [user, school] = await Promise.all([getCurrentUser(), getSetting<{ name?: string; short_name?: string; academic_year?: string }>("school")]);
  if (!user) redirect("/login");
  const disabled = await disabledFeatures(user);
  if (user.must_change_password) redirect("/change-password");
  const shellUser = {
    id: user.id,
    full_name: user.full_name,
    first_name: user.first_name,
    last_name: user.last_name,
    email: user.email,
    username: user.username,
    role: user.role,
    avatar_url: user.avatar_url,
  };
  const shellSchool = { name: school.name || "Academia", year: school.academic_year || "" };
  // Même mise en page (barre latérale) pour tous les rôles ; le contenu de la navigation dépend du rôle.
  const Shell = AppShell;
  return (
    <RealtimeProvider user={{ id: user.id, name: user.full_name, role: user.role }}>
      <Shell user={shellUser} school={shellSchool} disabled={disabled}>
        {children}
      </Shell>
    </RealtimeProvider>
  );
}
