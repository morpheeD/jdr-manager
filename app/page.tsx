"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export default function Home() {
  const [destination, setDestination] = useState("/connexion");
  const [label, setLabel] = useState("Connexion / Inscription");

  useEffect(() => {
    let active = true;
    async function checkSession() {
      if (!supabase) return;
      const { data } = await supabase.auth.getSession();
      if (active && data.session) {
        setDestination("/espace");
        setLabel("Accéder à mon espace");
      }
    }
    checkSession();
    const { data: listener } = supabase?.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setDestination(session ? "/espace" : "/connexion");
      setLabel(session ? "Accéder à mon espace" : "Connexion / Inscription");
    }) ?? { data: { subscription: { unsubscribe: () => {} } } };
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  return <main className="shell home">
    <header className="top">
      <div className="brand">Place D Jeux <span>By Fabulis</span></div>
      <span className="pill">Association de jeu de rôle</span>
    </header>
    <section className="hero">
      <div className="eyebrow">Sessions · Maîtres du jeu · Joueurs</div>
      <h1>Trouve ta table.<br /><em>Lance la partie.</em></h1>
      <p>Les dates de session, les scénarios proposés et les places ouvertes de Fabulis, réunis au même endroit.</p>
      <div className="actions">
        <a className="btn" href={destination}>{label}</a>
      </div>
    </section>
    <footer className="footer">Place D Jeux · By Fabulis</footer>
  </main>;
}
