import type { NextConfig } from "next";

const supabaseHost = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "").hostname;
  } catch {
    return undefined;
  }
})();

const nextConfig: NextConfig = {
  serverExternalPackages: ["postgres", "exceljs", "nodemailer", "bcryptjs"],
  images: {
    remotePatterns: supabaseHost ? [{ protocol: "https", hostname: supabaseHost }] : [],
  },
  experimental: {
    serverActions: { bodySizeLimit: "25mb" },
  },
  // Le code est fortement typé, mais la vérification TypeScript ne bloque pas le build
  // (lancez `npm run typecheck` pour l'exécuter séparément).
  typescript: { ignoreBuildErrors: true },
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
