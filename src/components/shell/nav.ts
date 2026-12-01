import {
  AppWindow,
  Blocks,
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GraduationCap,
  Handshake,
  Home,
  ToggleRight,
  LayoutDashboard,
  ListChecks,
  PenLine,
  Settings,
  Upload,
  UserCircle2,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/lib/auth/jwt";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: "notifications" | "pending";
  exact?: boolean;
}
export interface NavSection {
  title: string;
  items: NavItem[];
}

export function navFor(role: Role): NavSection[] {
  if (role === "student")
    return [
      {
        title: "Général",
        items: [
          { href: "/student", label: "Accueil", icon: Home, exact: true },
          { href: "/notifications", label: "Notifications", icon: Bell, badge: "notifications" },
          { href: "/calendar", label: "Calendrier", icon: CalendarDays },
        ],
      },
      {
        title: "Mon parcours",
        items: [
          { href: "/student/grades", label: "Mes cotes", icon: BarChart3 },
          { href: "/student/exams", label: "Tests en ligne", icon: ListChecks },
          { href: "/student/forms", label: "Formulaires", icon: ClipboardList },
          { href: "/student/documents", label: "Documents", icon: FolderOpen },
          { href: "/student/groups", label: "Mes groupes", icon: Handshake },
        ],
      },
      { title: "Compte", items: [{ href: "/profile", label: "Mon profil", icon: UserCircle2 }] },
    ];

  const sections: NavSection[] = [
    {
      title: "Général",
      items: [
        { href: "/dashboard", label: "Tableau de bord", icon: LayoutDashboard, exact: true },
        { href: "/notifications", label: "Notifications", icon: Bell, badge: "notifications" },
        { href: "/calendar", label: "Calendrier", icon: CalendarDays },
        { href: "/dashboard/documents", label: "Documents", icon: FileText },
        { href: "/apps", label: "Applications", icon: AppWindow },
      ],
    },
    {
      title: "Pédagogie",
      items: [
        { href: "/dashboard/students", label: "Étudiants", icon: UsersRound },
        { href: "/dashboard/groups", label: "Groupes de travail", icon: Handshake },
        { href: "/dashboard/courses", label: "Cours", icon: BookOpen },
        { href: "/dashboard/grades", label: "Saisie des cotes", icon: PenLine, exact: true },
        { href: "/dashboard/grades/sheet", label: "Fiches de cotation", icon: FileSpreadsheet },
        { href: "/dashboard/exams", label: "Tests en ligne", icon: ListChecks, badge: "pending" },
        { href: "/dashboard/forms", label: "Formulaires", icon: ClipboardList },
      ],
    },
  ];
  if (role === "admin") {
    sections.push({
      title: "Administration",
      items: [
        { href: "/dashboard/users", label: "Utilisateurs", icon: Users, exact: true },
        { href: "/dashboard/users/import", label: "Importer des comptes", icon: Upload },
        { href: "/dashboard/apps", label: "Accès aux applications", icon: Blocks },
        { href: "/dashboard/features", label: "Fonctionnalités", icon: ToggleRight },
        { href: "/dashboard/settings", label: "Paramètres", icon: Settings },
      ],
    });
    sections.push({
      title: "Espace étudiant",
      items: [{ href: "/student", label: "Vue étudiant", icon: GraduationCap }],
    });
  }
  return sections;
}

export const CRUMBS: Record<string, string> = {
  dashboard: "Tableau de bord",
  users: "Utilisateurs",
  import: "Import",
  courses: "Cours",
  grades: "Cotes",
  sheet: "Fiches de cotation",
  exams: "Tests en ligne",
  results: "Résultats",
  forms: "Formulaires",
  responses: "Réponses",
  documents: "Documents",
  settings: "Paramètres",
  student: "Espace étudiant",
  students: "Étudiants",
  apps: "Applications",
  calendar: "Calendrier",
  profile: "Profil",
  notifications: "Notifications",
  groups: "Groupes",
  features: "Fonctionnalités",
};
