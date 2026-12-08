import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Place D Jeux By Fabulis",
  description: "Gestion des sessions, maîtres du jeu et joueurs",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="fr-FR"><body>{children}</body></html>;
}
