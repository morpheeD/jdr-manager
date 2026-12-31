import Link from "next/link";

export default function SiteHeader() {
  return (
    <header className="site-banner">
      <Link href="/" aria-label="Place D Jeux By Fabulis — accueil">
        {/* Bannière originale fournie par l'utilisateur */}
        <img src="/place-djeux-header.jpeg" alt="Place D Jeux par Fabulis" />
      </Link>
    </header>
  );
}
