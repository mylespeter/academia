/**
 * Catalogue des applications intégrées.
 * Pour ajouter une application :
 *   1. ajoutez une entrée ici (clé unique) ;
 *   2. créez son composant dans src/components/apps/<clé>/ ;
 *   3. branchez-le dans src/app/(app)/apps/[key]/page.tsx (APP_COMPONENTS).
 * L'activation se fait ensuite par promotion dans « Applications » (admin).
 */
export interface AppDef {
  key: string;
  name: string;
  description: string;
  /** Nom d'icône lucide (voir components/apps/app-icon.tsx). */
  icon: "terminal" | "app";
  color: string;
  category: string;
}

export const APPS: AppDef[] = [
  {
    key: "cmd",
    name: "Invite de commandes",
    description: "Simulateur fidèle de l'invite de commandes Windows (cmd.exe) : dossiers, fichiers, réseau, scripts .bat… sans risque pour l'ordinateur.",
    icon: "terminal",
    color: "#0b2a5b",
    category: "Informatique",
  },
];

export const appByKey = (key: string) => APPS.find((a) => a.key === key) || null;
