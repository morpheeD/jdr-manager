"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function InvitationPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [valid, setValid] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    let active = true;
    async function verifyInvitation() {
      if (!supabase) {
        if (active) { setMessage("Service d'authentification indisponible."); setReady(true); }
        return;
      }

      try {
        const url = new URL(window.location.href);
        const isRecovery = url.searchParams.get("flow") === "recovery";
        if (active) setRecovery(isRecovery);
        const tokenHash = url.searchParams.get("token_hash");
        const type = url.searchParams.get("type");
        const code = url.searchParams.get("code");
        const authError = url.searchParams.get("error_description") || url.searchParams.get("error");

        if (authError) throw new Error(decodeURIComponent(authError.replace(/\+/g, " ")));

        if (tokenHash && (type === "invite" || type === "recovery" || type === "signup" || type === "magiclink")) {
          const { error } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: type as "invite" | "recovery" | "signup" | "magiclink",
          });
          if (error) throw error;
          window.history.replaceState({}, document.title, url.pathname);
        } else if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
          window.history.replaceState({}, document.title, url.pathname);
        }

        const { data: { session }, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (active) {
          setValid(!!session);
          setEmail(session?.user?.email || "");
          if (!session) setMessage("Le lien ne contient pas de session valide ou a expiré. Demande un nouveau lien à l'administrateur ou relance la réinitialisation.");
        }
      } catch (error) {
        if (active) {
          setValid(false);
          setMessage(error instanceof Error ? error.message : "Impossible de vérifier le lien d'invitation.");
        }
      } finally {
        if (active) setReady(true);
      }
    }

    verifyInvitation();
    return () => { active = false; };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setMessage("");
    if (!supabase) return;
    if (password.length < 8) { setMessage("Le mot de passe doit contenir au moins 8 caractères."); return; }
    if (password !== confirm) { setMessage("Les deux mots de passe ne correspondent pas."); return; }

    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      router.replace("/espace");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Impossible de définir le mot de passe.");
      setBusy(false);
    }
  }

  return (
    <main className="shell auth-shell">
      <a className="brand" href="/">🎲 Place D Jeux <span>By Fabulis</span></a>
      <section className="auth-card">
        <div className="eyebrow">{recovery?"Réinitialisation du mot de passe":"Invitation"}</div>
        <h1>{recovery?"Choisis un nouveau mot de passe.":"Bienvenue dans l'aventure."}</h1>
        <p className="muted">{recovery?"Définis un nouveau mot de passe pour retrouver l'accès à ton compte Place D Jeux By Fabulis.":"Choisis ton mot de passe pour activer ton compte Place D Jeux By Fabulis."}</p>
        {!ready ? <p className="muted">Vérification du lien…</p> : !valid ? (
          <div className="notice">{message || "Lien d'invitation invalide ou expiré."}</div>
        ) : (
          <>
            <form className="form" onSubmit={submit}>
              <div className="muted" style={{padding:"10px 12px",borderRadius:10,background:"rgba(255,255,255,0.06)"}}>
                <strong>Identifiant de connexion</strong><br />
                <span>{email || "Adresse e-mail non disponible"}</span>
              </div>
              <label>Nouveau mot de passe
                <div style={{display:"flex",gap:8,alignItems:"center"}}>
                  <input style={{flex:1,minWidth:0}} type={showPassword ? "text" : "password"} minLength={8} required autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
                  <button className="btn" type="button" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}>{showPassword ? "Masquer" : "Afficher"}</button>
                </div>
              </label>
              <label>Confirmer le mot de passe
                <input type={showPassword ? "text" : "password"} minLength={8} required autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} />
              </label>
              <button className="btn" type="submit" disabled={busy}>{busy ? "Enregistrement…" : recovery ? "Enregistrer mon nouveau mot de passe" : "Activer mon compte"}</button>
            </form>
            {message && <div className="notice" role="status">{message}</div>}
          </>
        )}
        <a className="back-link" href="/connexion">← Retour à la connexion</a>
      </section>
    </main>
  );
}
