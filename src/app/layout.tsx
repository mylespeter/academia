import { BusyOverlay } from "@/components/busy-overlay";
import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ToastProvider } from "@/components/ui/toast";
import { ConfirmProvider } from "@/components/ui/overlay";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

// Android : le clavier réduit la page au lieu de la recouvrir (le champ en cours reste visible)
export const viewport: Viewport = { width: "device-width", initialScale: 1, interactiveWidget: "resizes-content" };

export const metadata: Metadata = {
  title: { default: "Academia", template: "%s · Academia" },
  description: "Plateforme académique : cotes, examens, formulaires, documents",
  icons: { icon: [{ url: "/favicon.ico", sizes: "any" }, { url: "/icon.svg", type: "image/svg+xml" }], apple: "/brand/logo-256.png" },
};

// Applique le thème avant le premier rendu (évite le flash clair/sombre)
const themeScript = `(function(){try{var t=localStorage.getItem('theme');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark')}catch(e){}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <ToastProvider>
          <ConfirmProvider>{children}</ConfirmProvider>
        </ToastProvider>
        <BusyOverlay />
      </body>
    </html>
  );
}
