import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getSetting } from "@/lib/db";
import { AppShell } from "@/components/shell/app-shell";
import { RealtimeProvider } from "@/components/realtime-provider";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.must_change_password) redirect("/change-password");
  const school = await getSetting<{ name?: string; short_name?: string; academic_year?: string }>("school");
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
      <Shell user={shellUser} school={shellSchool}>
        {children}
      </Shell>
    </RealtimeProvider>
  );
}
