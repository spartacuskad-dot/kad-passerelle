import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kad Passerelle — PC ↔ Telegram ↔ Smartphone",
  description: "Passerelle entre Telegram, le PC et le smartphone : messages, fichiers, photos, notes, liens et presse-papiers.",
  manifest: "/manifest.json",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
