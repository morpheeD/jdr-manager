export default function Home() {
  return <main className="shell">
    <header className="top">
      <div className="brand">🎲 Place D Jeux <span>By Fabulis</span></div>
    </header>
    <section className="hero">
      <div className="actions" style={{justifyContent:"center", marginTop:0}}>
        <a className="btn" href="/connexion">Connexion / Inscription</a>
      </div>
    </section>
  </main>;
}
