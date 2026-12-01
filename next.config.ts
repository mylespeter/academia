import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // "postgres" est utilisé uniquement côté serveur (Node) pour l'installation automatique du schéma
  serverExternalPackages: ["postgres"],
  images: { unoptimized: true },
  typescript: { ignoreBuildErrors: true },
  eslint: { ignoreDuringBuilds: true },
  webpack: (config, { nextRuntime, isServer }) => {
    // Jamais de "postgres" dans les bundles Edge (middleware) ou navigateur
    if (nextRuntime === "edge" || !isServer) {
      config.resolve = config.resolve || {};
      config.resolve.alias = { ...(config.resolve.alias || {}), postgres: false };
      config.resolve.fallback = {
        ...(config.resolve.fallback || {}),
        net: false,
        tls: false,
        crypto: false,
        stream: false,
        perf_hooks: false,
        fs: false,
        os: false,
      };
    }
    return config;
  },
};

export default nextConfig;
