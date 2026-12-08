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

  return <main className="shell">
    <header className="top">
      <div className="brand">🎲 Place D Jeux <span>By Fabulis</span></div>
    </header>
    <section className="hero">
      <div className="actions" style={{justifyContent:"center", marginTop:0}}>
        <a className="btn" href={destination}>{label}</a>
      </div>
    </section>
  </main>;
}
