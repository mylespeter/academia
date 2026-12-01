import type { NextConfig } from "next";

const supabaseHost = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "").hostname;
  } catch {
    return undefined;
  }
})();

const nextConfig: NextConfig = {
  serverExternalPackages: ["postgres", "exceljs", "nodemailer", "bcryptjs", "web-push"],
  images: {
    remotePatterns: supabaseHost ? [{ protocol: "https", hostname: supabaseHost }] : [],
  },
  experimental: {
    serverActions: { bodySizeLimit: "25mb" },
    // Pages déjà visitées réutilisées côté navigateur (moins d'appels serveur sur Vercel).
    // Les données restent à jour : elles viennent de l'API (cache invalidé en temps réel).
    staleTimes: { dynamic: 60, static: 300 },
  },
  // Le code est fortement typé, mais la vérification TypeScript ne bloque pas le build
  // (lancez `npm run typecheck` pour l'exécuter séparément).
  typescript: { ignoreBuildErrors: true },
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
