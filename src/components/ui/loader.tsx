import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const SIZES = { xs: 14, sm: 16, md: 22, lg: 32, xl: 44 } as const;
type Size = keyof typeof SIZES;

/**
 * Indicateur de chargement : anneau (piste discrète + arc animé aux couleurs de la marque).
 * À utiliser partout où quelque chose se charge, sauf dans les tableaux (squelette + spinner).
 */
export function Spinner({ size = "sm", className, label }: { size?: Size; className?: string; label?: string }) {
  const px = SIZES[size];
  const stroke = px <= 16 ? 2.25 : px <= 22 ? 2.5 : 3;
  const r = (px - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg
      width={px}
      height={px}
      viewBox={`0 0 ${px} ${px}`}
      role="status"
      aria-label={label ?? "Chargement"}
      className={cn("shrink-0 animate-spin text-accent [animation-duration:0.75s]", className)}
    >
      <circle cx={px / 2} cy={px / 2} r={r} fill="none" stroke="currentColor" strokeWidth={stroke} className="opacity-15" />
      <circle
        cx={px / 2}
        cy={px / 2}
        r={r}
        fill="none"
        stroke="currentColor"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${c * 0.28} ${c}`}
        transform={`rotate(-90 ${px / 2} ${px / 2})`}
      />
    </svg>
  );
}

/**
 * Zone de chargement centrée (remplace un contenu qui n'est pas encore là).
 * `className` fixe la hauteur (ex. "h-64", "py-24") pour éviter les sauts de mise en page.
 */
export function Loader({ label = "Chargement…", size = "lg", className, children }: { label?: ReactNode; size?: Size; className?: string; children?: ReactNode }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 py-16 text-center", className)} aria-busy="true">
      <Spinner size={size} />
      {label && <p className="text-sm text-muted">{label}</p>}
      {children}
    </div>
  );
}

/** Chargement d'une page entière (dans le contenu, sous l'en-tête). */
export function PageLoader({ label = "Chargement…" }: { label?: ReactNode }) {
  return <Loader label={label} className="min-h-[50vh]" />;
}

/**
 * Valeur qui peut ne pas être encore chargée (chiffres, compteurs…) :
 * affiche un petit spinner à la place, sans décaler la mise en page.
 */
export function LoadingValue({ loading, children, size = "sm", className }: { loading: boolean; children: ReactNode; size?: Size; className?: string }) {
  if (loading)
    return (
      <span className={cn("inline-flex items-center align-middle", className)}>
        <Spinner size={size} />
      </span>
    );
  return <>{children}</>;
}
