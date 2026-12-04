import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kad Passerelle — PC ↔ Telegram ↔ Smartphone",
  description: "Passerelle entre Telegram, le PC et le smartphone : messages, fichiers, photos, notes, liens et presse-papiers.",
  manifest: "/manifest.json",
};

// Le viewport est un export séparé (Next 14) : dans `metadata` il serait ignoré.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
