import { Crown, NotebookPen, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/feedback";
import { ROLE_LABEL, type GroupRole } from "@/lib/groups-shared";

export const roleOf = (g: { leader_id: string | null; deputy_id: string | null; secretary_id: string | null }, id: string): GroupRole | null =>
  g.leader_id === id ? "leader" : g.deputy_id === id ? "deputy" : g.secretary_id === id ? "secretary" : null;

const ROLE_TONE = { leader: "blue", deputy: "purple", secretary: "green" } as const;

export function RoleIcon({ role, className = "h-3 w-3" }: { role: GroupRole; className?: string }) {
  return role === "leader" ? <Crown className={className} /> : role === "deputy" ? <ShieldCheck className={className} /> : <NotebookPen className={className} />;
}

/** Badge du rôle dans le groupe : Chef, Sous-chef, Secrétaire. */
export function RoleBadge({ role }: { role: GroupRole | null | undefined }) {
  if (!role) return null;
  return (
    <Badge tone={ROLE_TONE[role]}>
      <RoleIcon role={role} />
      {ROLE_LABEL[role]}
    </Badge>
  );
}
