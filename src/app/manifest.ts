import type { MetadataRoute } from "next";

/** Application installable (nécessaire pour les notifications push sur iPhone : « Sur l'écran d'accueil »). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Academia",
    short_name: "Academia",
    description: "Cotes, tests, formulaires et documents",
    start_url: "/",
    display: "standalone",
    background_color: "#0b1a4a",
    theme_color: "#0b1a4a",
    lang: "fr",
    icons: [
      { src: "/brand/logo-256.png", sizes: "256x256", type: "image/png" },
      { src: "/brand/logo-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
