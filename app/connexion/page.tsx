"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function ConnexionPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login"|"signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setMessage("");
    if (!supabase) {
      setMessage("Supabase n'est pas configuré. Renseigne les variables d'environnement dans .env.local.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email, password,
          options: { data: { display_name: displayName.trim() } }
        });
        if (error) throw error;
        if (data.session) router.push("/espace");
        else setMessage("Compte créé. Vérifie ta boîte mail pour confirmer ton adresse, puis connecte-toi.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.push("/espace");
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Une erreur est survenue.");
    } finally { setBusy(false); }
  }

  async function forgotPassword() {
    setMessage("");
    if (!supabase) { setMessage("Service d'authentification indisponible."); return; }
    if (!email.trim()) { setMessage("Saisis ton adresse e-mail pour recevoir le lien de réinitialisation."); return; }
    setResetBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/invitation?flow=recovery`,
      });
      if (error) throw error;
      setMessage("Si un compte correspond à cette adresse, un e-mail de réinitialisation vient d'être envoyé. Vérifie aussi tes courriers indésirables.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Impossible d'envoyer le lien de réinitialisation.");
    } finally { setResetBusy(false); }
  }

  return <main className="shell auth-shell">
    <a className="brand" href="/">🎲 Place D Jeux <span>By Fabulis</span></a>
    <section className="auth-card">
      <div className="eyebrow">Espace personnel</div>
      <h1>{mode === "login" ? "Content de te revoir." : "Rejoins l'aventure."}</h1>
      <p className="muted">{mode === "login" ? "Connecte-toi pour retrouver tes sessions." : "Crée ton compte joueur. Les accès MJ et administrateur sont attribués séparément."}</p>
      <form onSubmit={submit} className="form">
        {mode === "signup" && <label>Pseudonyme<input required minLength={2} maxLength={60} value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="Ton nom de joueur"/></label>}
        <label>Adresse e-mail<input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="toi@exemple.fr"/></label>
        <label>Mot de passe<input required type="password" minLength={8} autoComplete={mode==="login"?"current-password":"new-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder="8 caractères minimum"/></label>
        <button className="btn" disabled={busy}>{busy ? "Patiente…" : mode==="login" ? "Se connecter" : "Créer mon compte"}</button>
      </form>
      {mode==="login"&&<button type="button" className="text-button" disabled={resetBusy} onClick={forgotPassword}>{resetBusy?"Envoi…":"Mot de passe oublié ?"}</button>}
      {message && <div className="notice">{message}</div>}
      <p className="switch">{mode==="login" ? "Pas encore de compte ?" : "Déjà inscrit ?"} <button className="text-button" onClick={()=>{setMode(mode==="login"?"signup":"login");setMessage("");}}>{mode==="login"?"Créer un compte":"Se connecter"}</button></p>
      <a className="back-link" href="/">← Retour à l'accueil</a>
    </section>
  </main>;
}
