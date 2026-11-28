/**
 * Logo Academia — « Toque classique, épurée ».
 * Sans fond. En mode sombre : plateau bleu vif, bande bleu clair, gland vert clair (jamais de blanc).
 * Fichiers exportés : /public/brand (SVG, PNG 32/64/256/512, version sombre) et src/app/favicon.ico.
 */
export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden className={className}>
      <path d="M12 22 V33 Q24 41 36 33 V22 L24 27 Z" className="fill-brand-500 dark:fill-brand-400" />
      <polygon points="24,6 47,16 24,26 1,16" className="fill-navy-900 dark:fill-brand-600" />
      <path
        d="M24 16 L42 20 V33"
        fill="none"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-success-500 dark:stroke-success-400"
      />
      <circle cx="42" cy="36" r="3.2" className="fill-success-500 dark:fill-success-400" />
    </svg>
  );
}

/** Logo + nom (lockup horizontal). */
export function Logo({ name = "Academia", size = 28 }: { name?: string; size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark size={size} />
      <span className="font-semibold tracking-tight" style={{ fontSize: size * 0.62 }}>
        {name}
      </span>
    </span>
  );
}
