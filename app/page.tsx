import { CalendarDays, ShieldCheck, Swords, Users, History, Shuffle } from "lucide-react";

const features = [
  { icon: Users, title: "Espace joueurs", text: "Les joueurs créent leur compte, consultent les prochaines sessions et demandent une place à une table." },
  { icon: Swords, title: "Espace maîtres du jeu", text: "Les MJ connectés proposent leurs dates, scénarios, univers et capacités de table." },
  { icon: ShieldCheck, title: "Administration", text: "Tu valides les propositions, crées les dates et affectes les joueurs manuellement." },
  { icon: History, title: "Historique complet", text: "Chaque demande, décision et affectation est conservée pour garder une trace fiable." },
  { icon: Shuffle, title: "Aide à la rotation", text: "Une liste de suggestions met en avant les joueurs moins souvent servis et ceux refusés récemment." },
  { icon: CalendarDays, title: "Planning des sessions", text: "Une vue centralisée des dates, tables, scénarios, places disponibles et statuts." },
];

export default function Home() {
  return <main className="shell">
    <header className="top">
      <div className="brand">🎲 Place D Jeux <span>By Fabulis</span></div>
      <div className="pill">Version de développement · V4</div>
    </header>
    <section className="hero">
      <div className="eyebrow">L'organisation de tes parties, simplement</div>
      <h1>Moins de gestion.<br/>Plus d'aventures.</h1>
      <p>La plateforme centrale pour organiser tes sessions de jeu de rôle, coordonner les maîtres du jeu et répartir les places entre 30 à 50 joueurs.</p>
      <div className="actions">
        <a className="btn" href="/connexion">Connexion / Inscription</a>
        <a className="btn secondary" href="#fonctionnalites">Découvrir les espaces</a>
      </div>
    </section>
    <h2 className="section-title" id="fonctionnalites">Une plateforme, trois espaces</h2>
    <section className="grid">
      {features.map(({icon: Icon,title,text}) => <article className="card" key={title}>
        <Icon size={25} color="#b9a2ff"/>
        <h3>{title}</h3><p>{text}</p>
      </article>)}
    </section>
    <h2 className="section-title">Cycle de vie d'une session</h2>
    <section className="steps">
      <div className="step"><b>01 · Proposition</b>Un MJ connecté soumet un scénario et ses disponibilités.</div>
      <div className="step"><b>02 · Validation</b>L'administrateur valide le MJ et rattache la proposition à une date.</div>
      <div className="step"><b>03 · Inscriptions</b>Les joueurs demandent une place sur une table ouverte.</div>
      <div className="step"><b>04 · Affectation</b>L'administrateur compose les tables et consulte les suggestions de rotation.</div>
    </section>
    <div className="notice">Socle de développement : Next.js + Supabase (PostgreSQL et authentification). Avant toute mise en ligne, configure les variables Supabase et applique le schéma SQL fourni dans le dossier <b>supabase/</b>.</div>
    <footer className="footer">Place D Jeux By Fabulis · Gestion de sessions de jeu de rôle</footer>
  </main>;
}
