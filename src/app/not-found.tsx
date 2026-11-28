import Link from "next/link";

export default function NotFound() {
  return (
    <div className="grid min-h-screen place-items-center p-6 text-center">
      <div>
        <p className="text-7xl font-semibold tracking-tight text-navy-900 dark:text-brand-400">404</p>
        <p className="mt-3 text-lg font-medium">Page introuvable</p>
        <p className="mt-1 text-sm text-muted">La page demandée n&apos;existe pas ou a été déplacée.</p>
        <Link href="/" className="mt-6 inline-block rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-fg">
          Retour à l&apos;accueil
        </Link>
      </div>
    </div>
  );
}
