"use client";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
export default function InvitationPage() {
  const router=useRouter();
  const [ready,setReady]=useState(false),[valid,setValid]=useState(false);
  const [password,setPassword]=useState(""),[confirm,setConfirm]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
  useEffect(()=>{let active=true;(async()=>{if(!supabase){setMessage("Service d'authentification indisponible.");setReady(true);return;}
    const {data:{session}}=await supabase.auth.getSession();if(active){setValid(!!session);if(!session)setMessage("Le lien d'invitation est invalide ou expiré. Demande une nouvelle invitation à un administrateur.");setReady(true);}})();return()=>{active=false;};},[]);
  async function submit(e:FormEvent){e.preventDefault();setMessage("");if(!supabase)return;
    if(password.length<8){setMessage("Le mot de passe doit contenir au moins 8 caractères.");return;}
    if(password!==confirm){setMessage("Les deux mots de passe ne correspondent pas.");return;}
    setBusy(true);const {error}=await supabase.auth.updateUser({password});setBusy(false);
    if(error)setMessage(error.message);else router.replace("/espace");
  }
  return <main className="shell auth-shell"><a className="brand" href="/">🎲 JDR <span>MANAGER</span></a><section className="auth-card">
    <div className="eyebrow">Invitation</div><h1>Bienvenue dans l'aventure.</h1><p className="muted">Choisis ton mot de passe pour activer ton compte JDR Manager.</p>
    {!ready?<p className="muted">Vérification du lien…</p>:!valid?<div className="notice">{message}</div>:<>
      <form className="form" onSubmit={submit}>
        <label>Nouveau mot de passe<input type="password" minLength={8} required autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
        <label>Confirmer le mot de passe<input type="password" minLength={8} required autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>
        <button className="btn" disabled={busy}>{busy?"Activation…":"Activer mon compte"}</button>
      </form>{message&&<div className="notice">{message}</div>}
    </>}
    <a className="back-link" href="/connexion">← Retour à la connexion</a>
  </section></main>;
}