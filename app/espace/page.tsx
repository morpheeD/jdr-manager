"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Profile = { id:string; display_name:string; role:"player"|"gm"|"admin"; email:string|null; is_locked:boolean; is_member:boolean|null };
type GameDate = { id:string; title:string; starts_at:string; ends_at:string; location:string|null; referent:string|null; status?:string };
type TableRow = { id:string; gm_id?:string; proposal_id?:string|null; game_date_id?:string; seats_remaining?:number; scenario_title:string; system_name:string|null; description:string|null; capacity:number; status:string; level:string; format:string; expected_sessions:number|null; game_dates:{title:string;starts_at:string;location:string|null}|null; gm:{display_name:string}|null };
type Proposal = { id:string; gm_id:string; scenario_title:string; system_name:string|null; description:string|null; preferred_date:string; max_players:number; level:string; format:string; expected_sessions:number|null; status:string; gm:{display_name:string}|null };
type Registration = { id:string; player_id?:string; status:string; attendance_status?:string|null; requested_at:string; player_name?:string; table_name?:string; gm_name?:string; game_date?:string; table_id?:string; scenario_title?:string|null; game_date_title?:string|null; starts_at?:string|null; location?:string|null; game_tables?:{scenario_title:string;capacity:number;game_dates:{starts_at:string;title:string;location:string|null}|null}|null };
type RosterEntry = { registration_id:string; table_id:string; scenario_title:string; player_name:string; status:string; requested_at:string; game_date:string; game_starts_at:string; game_location:string|null };
type HistoryEntry = { id:string; registration_id:string|null; table_id:string|null; player_id:string; action:string; reason:string|null; occurred_at:string; player_name:string; scenario_title:string|null; date_title:string|null; game_starts_at:string|null; gm_name:string|null };

export default function EspacePage() {
  const router = useRouter();
  const [profile,setProfile] = useState<Profile|null>(null);
  const [tables,setTables] = useState<TableRow[]>([]);
  const [availableTables,setAvailableTables] = useState<TableRow[]>([]);
  const [dates,setDates] = useState<GameDate[]>([]);
  const [proposals,setProposals] = useState<Proposal[]>([]);
  const [registrations,setRegistrations] = useState<Registration[]>([]);
  const [roster,setRoster] = useState<RosterEntry[]>([]);
  const [rotation,setRotation] = useState<any[]>([]);
  const [rotationTable,setRotationTable] = useState("");
  const [history,setHistory] = useState<HistoryEntry[]>([]);
  const [selectedPlayerId,setSelectedPlayerId] = useState("");
  const [users,setUsers] = useState<Profile[]>([]);
  const [inviteName,setInviteName] = useState("");
  const [inviteEmail,setInviteEmail] = useState("");
  const [inviteRole,setInviteRole] = useState<"gm"|"admin"|"player">("gm");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState("");
  const [dateTitle,setDateTitle] = useState("");
  const [dateAt,setDateAt] = useState("");
  const [dateEndAt,setDateEndAt] = useState("");
  const [dateLocation,setDateLocation] = useState("");
  const [dateReferent,setDateReferent] = useState("");
  const [editingDateId,setEditingDateId] = useState("");
  const [editDateTitle,setEditDateTitle] = useState("");
  const [editDateAt,setEditDateAt] = useState("");
  const [editDateEndAt,setEditDateEndAt] = useState("");
  const [editDateLocation,setEditDateLocation] = useState("");
  const [editDateReferent,setEditDateReferent] = useState("");
  const [scenario,setScenario] = useState("");
  const [system,setSystem] = useState("");
  const [proposalDate,setProposalDate] = useState("");
  const [capacity,setCapacity] = useState("5");
  const [description,setDescription] = useState("");
  const [level,setLevel] = useState<"beginner"|"first_experience"|"expert">("beginner");
  const [format,setFormat] = useState<"one_shot"|"campaign">("one_shot");
  const [expectedSessions,setExpectedSessions] = useState("6");
  const [selectedDate,setSelectedDate] = useState("");
  const [tableProposal,setTableProposal] = useState("");
  const [overviewDate,setOverviewDate] = useState("");
  const [currentTime,setCurrentTime] = useState(()=>Date.now());

  const load = useCallback(async () => {
    if (!supabase) { setError("Supabase n'est pas configuré. Ajoute les clés dans .env.local."); return; }
    const {data:{user},error:authError} = await supabase.auth.getUser();
    if (authError || !user) { router.replace("/connexion"); return; }
    const {data:p,error:profileError} = await supabase.from("profiles").select("id,display_name,role,email,is_locked,is_member").eq("id",user.id).single();
    if (profileError) { setError("Profil introuvable. Vérifie que le schéma SQL a bien été appliqué."); return; }
    if (p.is_locked) {
      await supabase.auth.signOut();
      router.replace("/connexion?locked=1");
      return;
    }
    setProfile(p as Profile);
    if (p.role==="player") {
      const {data:available} = await supabase.rpc("list_open_tables");
      setTables((available||[]).filter((row:any)=>new Date(row.starts_at).getTime()>=Date.now()).map((row:any)=>({
        id:row.table_id, scenario_title:row.scenario_title, system_name:row.system_name,
        description:row.description, capacity:row.capacity, seats_remaining:Number(row.seats_remaining),
        level:row.level, format:row.format, expected_sessions:row.expected_sessions,
        status:"open", game_dates:{title:row.session_title,starts_at:row.starts_at,location:row.location},
        gm:null
      })) as TableRow[]);
    } else {
      let tableQuery = supabase.from("game_tables").select("id,gm_id,proposal_id,game_date_id,scenario_title,system_name,description,capacity,status,level,format,expected_sessions,game_dates(title,starts_at,location),gm:profiles!game_tables_gm_id_fkey(display_name)").order("created_at",{ascending:false});
      if (p.role==="gm") tableQuery = tableQuery.eq("gm_id",user.id).in("status",["open","planning","full"]);
      const {data:t} = await tableQuery;
      setTables((t||[]) as unknown as TableRow[]);
    }
    if (p.role==="gm" || p.role==="admin") {
      let dateQuery = supabase.from("game_dates").select("id,title,starts_at,ends_at,location,referent,status").order("starts_at",{ascending:true});
      if (p.role==="gm") dateQuery = dateQuery.in("status",["planning","open"]).gt("starts_at",new Date().toISOString());
      const {data:ds} = await dateQuery;
      setDates((ds||[]) as GameDate[]);
    }
    if (p.role==="gm") {
      const {data:available,error:availableError} = await supabase.rpc("list_open_tables");
      if (availableError) setError("Impossible de charger les tables ouvertes : "+availableError.message);
      const {data:gmTables} = await supabase.from("game_tables").select("game_dates(starts_at)").eq("gm_id",user.id).in("status",["open","planning","full"]);
      const datesWhereGmIsGM = new Set((gmTables||[]).map((table:any)=>table.game_dates?.starts_at).filter(Boolean));
      setAvailableTables((available||[]).filter((row:any)=>new Date(row.starts_at).getTime()>Date.now()&&!datesWhereGmIsGM.has(row.starts_at)).map((row:any)=>({
        id:row.table_id,scenario_title:row.scenario_title,system_name:row.system_name,description:row.description,
        capacity:row.capacity,seats_remaining:Number(row.seats_remaining),level:row.level,format:row.format,
        expected_sessions:row.expected_sessions,status:"open",
        game_dates:{title:row.session_title,starts_at:row.starts_at,location:row.location},gm:null
      })) as TableRow[]);
    }
    if (p.role==="admin") {
      const {data:available,error:availableError} = await supabase.rpc("list_open_tables");
      if (availableError) setError("Impossible de charger les tables ouvertes : "+availableError.message);
      const {data:adminGmTables} = await supabase.from("game_tables")
        .select("game_dates(starts_at)")
        .eq("gm_id",user.id)
        .in("status",["open","planning","full"]);
      const datesWhereAdminIsGM = new Set((adminGmTables||[])
        .map((table:any)=>table.game_dates?.starts_at)
        .filter(Boolean));
      setAvailableTables((available||[])
        .filter((row:any)=>new Date(row.starts_at).getTime()>Date.now()&&!datesWhereAdminIsGM.has(row.starts_at))
        .map((row:any)=>({
          id:row.table_id, scenario_title:row.scenario_title, system_name:row.system_name,
          description:row.description, capacity:row.capacity, seats_remaining:Number(row.seats_remaining),
          level:row.level, format:row.format, expected_sessions:row.expected_sessions,
          status:"open", game_dates:{title:row.session_title,starts_at:row.starts_at,location:row.location}, gm:null
        })) as TableRow[]);
    }
    if (p.role==="admin") {
      const {data:people} = await supabase.from("profiles").select("id,display_name,role,email,is_locked,is_member").order("created_at",{ascending:false});
      setUsers((people||[]) as Profile[]);
    }
    if (p.role==="admin") {
      const {data:pr} = await supabase.from("gm_proposals").select("id,gm_id,scenario_title,system_name,description,preferred_date,max_players,level,format,expected_sessions,status,gm:profiles!gm_proposals_gm_id_fkey(display_name)").order("created_at",{ascending:false});
      setProposals((pr||[]) as unknown as Proposal[]);
    }
    if (p.role==="player" || p.role==="gm") {
      const {data:r,error:registrationError} = await supabase.rpc("list_my_registrations_with_attendance");
      if (registrationError) setError("Impossible de charger tes demandes : "+registrationError.message);
      setRegistrations((r||[]).map((row:any)=>({...row,player_id:user.id})) as Registration[]);
    }
    if (p.role==="gm" || p.role==="admin") {
      const {data:privateRoster} = await supabase.rpc("list_private_roster");
      setRoster((privateRoster||[]) as RosterEntry[]);
    }
    if (p.role==="admin") {
      const {data:allRegs} = await supabase.from("registrations")
        .select("id,table_id,status,requested_at,player_id,profiles!registrations_player_id_fkey(display_name),game_tables(scenario_title,game_dates(title,starts_at))")
        .order("requested_at",{ascending:true});
      setRegistrations((allRegs||[]).map((r:any)=>({
        id:r.id, table_id:r.table_id, player_id:r.player_id, status:r.status, requested_at:r.requested_at,
        player_name:r.profiles?.display_name || "Joueur",
        table_name:r.game_tables?.scenario_title || "Table",
        game_date:r.game_tables?.game_dates?.title || "",
        starts_at:r.game_tables?.game_dates?.starts_at || null,
        game_tables:r.game_tables
      })));
      const {data:hist,error:historyError} = await supabase.from("assignment_history")
        .select("id,registration_id,table_id,player_id,action,reason,occurred_at,profiles!assignment_history_player_id_fkey(display_name),game_tables(scenario_title,game_dates(title,starts_at),gm:profiles!game_tables_gm_id_fkey(display_name))")
        .order("occurred_at",{ascending:false});
      if(historyError) setError("Impossible de charger l'historique des joueurs : "+historyError.message);
      setHistory((hist||[]).map((h:any)=>({
        id:h.id, registration_id:h.registration_id, table_id:h.table_id, player_id:h.player_id,
        action:h.action, reason:h.reason, occurred_at:h.occurred_at,
        player_name:h.profiles?.display_name||"Joueur",
        scenario_title:h.game_tables?.scenario_title||null,
        date_title:h.game_tables?.game_dates?.title||null,
        game_starts_at:h.game_tables?.game_dates?.starts_at||null,
        gm_name:h.game_tables?.gm?.display_name||null
      })));
    }
  },[router]);

  useEffect(()=>{ load(); },[load]);
  useEffect(()=>{
    const refreshTime=()=>setCurrentTime(Date.now());
    const interval=window.setInterval(refreshTime,30_000);
    window.addEventListener("focus",refreshTime);
    return ()=>{window.clearInterval(interval);window.removeEventListener("focus",refreshTime);};
  },[]);

  async function logout(){ if(supabase) await supabase.auth.signOut(); router.replace("/"); }
  async function inviteUser(e:FormEvent){
    e.preventDefault();
    if(!supabase || busy) return;
    setBusy(true); setNotice(""); setError("");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    try {
      const {data:{session},error:sessionError} = await supabase.auth.getSession();
      if(sessionError) throw sessionError;
      if(!session?.access_token) throw new Error("Session expirée. Reconnecte-toi.");
      const response = await fetch("https://vqzmzsmkzxfhrjmjvisj.supabase.co/functions/v1/admin-invite-user",{
        method:"POST",
        headers:{"Content-Type":"application/json","Authorization":`Bearer ${session.access_token}`},
        body:JSON.stringify({email:inviteEmail.trim(),display_name:inviteName.trim(),role:inviteRole}),
        signal:controller.signal
      });
      const responseText = await response.text();
      let result:any = {};
      try { result = responseText ? JSON.parse(responseText) : {}; } catch { throw new Error("Réponse inattendue du service d'invitation. Vérifie si le mail a été reçu avant de réessayer."); }
      if(!response.ok) throw new Error(result.error||`Erreur lors de l'envoi (HTTP ${response.status}).`);
      setNotice("Invitation envoyée à "+inviteEmail.trim()+". Le destinataire doit ouvrir le lien reçu pour choisir son mot de passe.");
      setInviteName(""); setInviteEmail(""); setInviteRole("gm");
      void load();
    } catch(err) {
      if(err instanceof Error && err.name==="AbortError") {
        setError("Le service met trop de temps à répondre. L'e-mail a peut-être déjà été envoyé : vérifie la boîte du destinataire avant de renvoyer l'invitation.");
      } else {
        setError(err instanceof Error?err.message:"Erreur lors de l'invitation.");
      }
    } finally {
      window.clearTimeout(timeout);
      setBusy(false);
    }
  }
  async function changeUserRole(userId:string,role:"player"|"gm"|"admin"){
    if(!supabase)return;setBusy(true);setNotice("");setError("");
    const {error}=await supabase.from("profiles").update({role}).eq("id",userId);
    setBusy(false);
    if(error)setError(error.message);else{setNotice("Rôle mis à jour.");load();}
  }
  async function changeMembership(userId:string,value:string){
    if(!supabase||busy)return;
    setBusy(true);setNotice("");setError("");
    const is_member=value===""?null:value==="true";
    try {
      const {data,error}=await supabase.from("profiles")
        .update({is_member})
        .eq("id",userId)
        .select("id,is_member")
        .single();
      if(error)throw error;
      if(!data)throw new Error("Supabase n'a confirmé aucune ligne modifiée.");
      setUsers(current=>current.map(user=>user.id===userId?{...user,is_member:data.is_member}:user));
      setNotice("Statut d'adhésion mis à jour.");
    } catch(err) {
      setError("Impossible de mettre à jour l'adhésion : "+(err instanceof Error?err.message:"Erreur inconnue."));
    } finally {
      setBusy(false);
    }
  }
  async function lockUser(userId:string,locked:boolean){
    if(!supabase||busy)return;
    const target=users.find(u=>u.id===userId);
    if(!target)return;
    if(locked&&!window.confirm("Verrouiller le compte de "+target.display_name+" ? Cette personne sera déconnectée et ne pourra plus se connecter."))return;
    setBusy(true);setNotice("");setError("");
    try{
      const {data:{session},error:sessionError}=await supabase.auth.getSession();
      if(sessionError)throw sessionError;
      if(!session?.access_token)throw new Error("Session expirée. Reconnecte-toi.");
      const response=await fetch("https://vqzmzsmkzxfhrjmjvisj.supabase.co/functions/v1/admin-lock-user",{
        method:"POST",
        headers:{"Content-Type":"application/json","Authorization":`Bearer ${session.access_token}`},
        body:JSON.stringify({user_id:userId,locked})
      });
      const result=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(result.error||"Impossible de modifier l'accès de cet utilisateur.");
      setNotice(locked?"Le compte de "+target.display_name+" est verrouillé.":"Le compte de "+target.display_name+" est déverrouillé.");
      await load();
    }catch(err){setError(err instanceof Error?err.message:"Erreur lors du verrouillage du compte.");}
    finally{setBusy(false);}
  }
  async function createDate(e:FormEvent){
    e.preventDefault(); if(!supabase||!profile)return;
    if (!dateAt || new Date(dateAt).getTime() <= Date.now()) { setError("La date de jeu doit être strictement dans le futur."); return; }
    if (!dateEndAt || new Date(dateEndAt) <= new Date(dateAt)) { setError("L’heure de fin doit être postérieure à l’heure de début."); return; }
    setBusy(true);setNotice("");setError("");
    const {error}=await supabase.from("game_dates").insert({title:dateTitle,starts_at:new Date(dateAt).toISOString(),ends_at:new Date(dateEndAt).toISOString(),location:dateLocation||null,referent:dateReferent.trim(),created_by:profile.id});
    setBusy(false); if(error)setError(error.message);else{setNotice("Date créée.");setDateTitle("");setDateAt("");setDateEndAt("");setDateLocation("");setDateReferent("");load();}
  }
  function startEditDate(d:GameDate){
    const localValue=(value:string)=>{const date=new Date(value);date.setMinutes(date.getMinutes()-date.getTimezoneOffset());return date.toISOString().slice(0,16);};
    setEditingDateId(d.id);setEditDateTitle(d.title);setEditDateAt(localValue(d.starts_at));setEditDateEndAt(localValue(d.ends_at));setEditDateLocation(d.location||"");setEditDateReferent(d.referent||"");
  }
  async function saveDate(e:FormEvent){
    e.preventDefault();if(!supabase||!editingDateId)return;
    const currentDate=dates.find(d=>d.id===editingDateId);
    const newStartTime=editDateAt?new Date(editDateAt).getTime():NaN;
    const oldStartTime=currentDate?new Date(currentDate.starts_at).getTime():NaN;
    const newEndTime=editDateEndAt?new Date(editDateEndAt).getTime():NaN;
    const oldEndTime=currentDate?new Date(currentDate.ends_at).getTime():NaN;
    const eventAlreadyEnded=Number.isFinite(oldEndTime)&&oldEndTime<=Date.now();
    if(eventAlreadyEnded&&(newStartTime!==oldStartTime||newEndTime!==oldEndTime)){setError("Cette date est terminée : seuls le titre, le lieu et le référent peuvent être modifiés.");return;}
    if(!editDateAt||!Number.isFinite(newStartTime)||(newStartTime<=Date.now()&&newStartTime!==oldStartTime)){setError("Tu ne peux pas déplacer ou réactiver une date dans le passé. Pour une date historique, conserve son horaire ou annule-la.");return;}
    if(!editDateEndAt||!Number.isFinite(newEndTime)||newEndTime<=newStartTime){setError("L’heure de fin doit être postérieure à l’heure de début.");return;}
    setBusy(true);setError("");setNotice("");
    const {error}=await supabase.rpc("admin_update_game_date",{target_game_date_id:editingDateId,new_title:editDateTitle.trim(),new_starts_at:new Date(editDateAt).toISOString(),new_ends_at:new Date(editDateEndAt).toISOString(),new_location:editDateLocation,new_referent:editDateReferent});
    setBusy(false);
    if(error)setError(error.message);else{setNotice("Date modifiée. Les propositions en attente ou validées ont été recalées sur le nouvel horaire.");setEditingDateId("");await load();}
  }
  async function cancelDate(d:GameDate){
    if(!supabase||busy)return;
    if(!window.confirm("Annuler « "+d.title+" » ? Toutes les tables de cette date seront annulées et les demandes des joueurs passeront en statut annulé. L’historique sera conservé."))return;
    setBusy(true);setError("");setNotice("");
    const {data,error}=await supabase.rpc("admin_cancel_game_date",{target_game_date_id:d.id});
    setBusy(false);
    if(error)setError(error.message);else{setNotice("Date annulée. "+Number(data?.tables_cancelled||0)+" table(s), "+Number(data?.registrations_cancelled||0)+" inscription(s) et "+Number(data?.proposals_closed||0)+" proposition(s) clôturée(s). L’historique est conservé.");setEditingDateId("");await load();}
  }
  async function createProposal(e:FormEvent){
    e.preventDefault(); if(!supabase||!profile)return;
    const plannedDate=dates.find(d=>d.id===proposalDate);
    if(!plannedDate){setError("Sélectionne une date planifiée par l'administrateur.");return;}
    if(new Date(plannedDate.starts_at).getTime()<=Date.now()){
      setError("Impossible de proposer une partie sur une date passée ou déjà commencée. Sélectionne une autre date.");
      return;
    }
    if(format==="campaign" && (!Number.isInteger(Number(expectedSessions)) || Number(expectedSessions)<2 || Number(expectedSessions)>100)){setError("Indique un nombre de sessions compris entre 2 et 100 pour une campagne.");return;}
    setBusy(true);setNotice("");setError("");
    const {error}=await supabase.from("gm_proposals").insert({gm_id:profile.id,preferred_date:plannedDate.starts_at,scenario_title:scenario,system_name:system||null,description:description||null,max_players:Number(capacity),level,format,expected_sessions:format==="campaign"?Number(expectedSessions):null});
    setBusy(false);if(error)setError(error.message);else{setNotice(profile.role==="admin"?"Ta proposition est enregistrée. Tu peux la valider dans « Propositions des MJ ».":"Proposition envoyée à l'administrateur.");setScenario("");setSystem("");setDescription("");setProposalDate("");}
  }
  async function register(tableId:string){
    if(!supabase||!profile)return;
    const existing=registrations.find(r=>r.table_id===tableId&&r.player_id===profile.id);
    if(existing){setError(existing.status==="accepted"?"Tu es déjà accepté à cette table.":"Tu as déjà une demande ou une décision enregistrée pour cette table.");return;}
    const targetTable=availableTables.find(t=>t.id===tableId) || tables.find(t=>t.id===tableId);
    const targetStartsAt=targetTable?.game_dates?.starts_at;
    if(!targetStartsAt || new Date(targetStartsAt).getTime()<=Date.now()){
      setError("Cette date est passée ou a commencé : les inscriptions sont fermées.");
      return;
    }
    const activeStatuses=["requested","accepted","waitlisted"];
    const alreadyBookedSameDate=registrations.some(registration=>
      registration.player_id===profile.id &&
      registration.table_id!==tableId &&
      activeStatuses.includes(registration.status) &&
      !!registration.starts_at &&
      new Date(registration.starts_at).getTime()===new Date(targetStartsAt).getTime()
    );
    if(alreadyBookedSameDate){
      setError("Tu as déjà une inscription active ou en attente sur une autre table à cette date.");
      return;
    }
    if(profile.role==="admin" &&
      tables.some(t=>t.gm_id===profile.id && t.game_dates?.starts_at===targetStartsAt)){
      setError("Tu ne peux pas t'inscrire comme joueur à cette date : tu es déjà MJ d'une table.");
      return;
    }
    setBusy(true);setNotice("");setError("");
    const {data:existingRegistration,error:checkError}=await supabase.from("registrations").select("id,status").eq("table_id",tableId).eq("player_id",profile.id).maybeSingle();
    if(checkError){setBusy(false);setError(checkError.message);return;}
    if(existingRegistration){setBusy(false);setError(existingRegistration.status==="accepted"?"Tu es déjà accepté à cette table.":"Tu as déjà une demande ou une décision enregistrée pour cette table.");await load();return;}
    const {error}=await supabase.from("registrations").insert({table_id:tableId,player_id:profile.id});
    setBusy(false);if(error)setError(error.message);else{setNotice("Demande d'inscription envoyée.");load();}
  }
  async function decide(id:string,status:"accepted"|"rejected"|"waitlisted"){
    if(!supabase||!profile)return;setBusy(true);setNotice("");setError("");
    const {error}=await supabase.from("registrations").update({status,decided_by:profile.id,decided_at:new Date().toISOString()}).eq("id",id);
    setBusy(false);if(error)setError(error.message);else{setNotice("Décision enregistrée.");load();}
  }
  async function reviewProposal(id:string,status:"approved"|"rejected"){
    if(!supabase||!profile)return;
    const target=proposals.find(p=>p.id===id);
    const targetDateIsActive=!!target&&dates.some(d=>["planning","open"].includes(d.status||"planning")&&new Date(d.starts_at).getTime()>Date.now()&&new Date(d.starts_at).getTime()===new Date(target.preferred_date).getTime());
    if(status==="approved" && !targetDateIsActive){
      setError("Impossible de valider cette proposition : sa date est passée, annulée ou indisponible.");
      return;
    }
    setBusy(true);setNotice("");setError("");
    const {error}=await supabase.from("gm_proposals").update({status,reviewed_by:profile.id,reviewed_at:new Date().toISOString()}).eq("id",id);
    setBusy(false);if(error)setError(error.message);else{setNotice("Proposition mise à jour.");load();}
  }
  async function markAttendance(registrationId:string, action:"attended"|"no_show"){
    if(!supabase)return;
    setBusy(true);setError("");setNotice("");
    const {error}=await supabase.rpc("admin_record_attendance",{target_registration_id:registrationId,attendance_action:action});
    setBusy(false);
    if(error)setError(error.message);else{setNotice(action==="attended"?"Présence enregistrée.":"Absence enregistrée.");load();}
  }
  async function loadRotation(tableId:string){
    if(!supabase)return;
    setRotationTable(tableId);
    const {data,error}=await supabase.rpc("admin_rotation_suggestions",{target_table_id:tableId});
    if(error){setError(error.message);return;}
    setRotation(data||[]);
  }
  async function createTable(e:FormEvent){
    e.preventDefault();if(!supabase||!profile)return;setBusy(true);setNotice("");setError("");
    const prop=proposals.find(p=>p.id===tableProposal);
    if(!prop){setError("Sélectionne une proposition validée.");setBusy(false);return;}
    const plannedDate=futureDates.find(d=>d.id===selectedDate);
    if(!plannedDate){
      setError("Impossible de créer une table sur une date passée ou déjà commencée.");
      setBusy(false);
      return;
    }
    if(new Date(prop.preferred_date).getTime()<=Date.now()){
      setError("Cette proposition concerne une date passée ou déjà commencée. Le MJ doit proposer une nouvelle date.");
      setBusy(false);
      return;
    }
    if(new Date(plannedDate.starts_at).getTime()!==new Date(prop.preferred_date).getTime()){setError("La date de la table doit correspondre à la date choisie par le MJ dans sa proposition.");setBusy(false);return;}
    const {data:existing,error:existingError}=await supabase.from("game_tables").select("id").eq("proposal_id",prop.id).limit(1);
    if(existingError){setError(existingError.message);setBusy(false);return;}
    if(existing?.length){setError("Une table existe déjà pour cette proposition. Consulte la liste des tables de la date.");setBusy(false);return;}
    const {error}=await supabase.from("game_tables").insert({game_date_id:selectedDate,proposal_id:prop.id,gm_id:prop.gm_id,scenario_title:prop.scenario_title,system_name:prop.system_name,description:prop.description,capacity:prop.max_players,status:"open",level:prop.level,format:prop.format,expected_sessions:prop.expected_sessions});
    setBusy(false);if(error)setError(error.message);else{setNotice("Table créée.");setTableProposal("");setOverviewDate(selectedDate);load();}
  }

  if(error && !profile) return <main className="shell"><a className="brand" href="/">Place D Jeux <span>By Fabulis</span></a><div className="notice">{error}</div><a href="/connexion" className="btn">Se connecter</a></main>;
  if(!profile) return <main className="shell"><p className="muted">Chargement de ton espace…</p></main>;
  const playerOpenTables = tables.filter(t=>!!t.game_dates?.starts_at && new Date(t.game_dates.starts_at).getTime()>currentTime);
  const adminOpenTables = availableTables.filter(t=>!!t.game_dates?.starts_at && new Date(t.game_dates.starts_at).getTime()>currentTime);
  const gmOpenTables = availableTables.filter(t=>!!t.game_dates?.starts_at && new Date(t.game_dates.starts_at).getTime()>currentTime);
  const futureDates = dates.filter(d=>new Date(d.starts_at).getTime()>currentTime&&["planning","open"].includes(d.status||"planning"));
  const registrationForTable = (tableId:string) => registrations.find(r=>r.table_id===tableId&&r.player_id===profile?.id);
  const registrationLabel = (status:string) => status==="accepted"?"Acceptée":status==="requested"?"En attente":status==="waitlisted"?"Liste d’attente":status==="rejected"?"Refusée":status==="cancelled"?"Annulée":status;
  const tableStatusLabel = (status:string,startsAt?:string) => (["open","planning","full"].includes(status)&&startsAt&&new Date(startsAt).getTime()<=currentTime)?"Clôturée (date passée)":status==="open"?"Inscriptions ouvertes":status==="planning"?"Planifiée":status==="full"?"Complète":status==="completed"?"Terminée":status==="cancelled"?"Annulée":status;
  const proposalStatusLabel = (status:string) => status==="pending"?"En attente":status==="approved"?"Validée":status==="rejected"?"Refusée":status;
  const playerUpcoming = registrations.filter(r=>r.attendance_status!=="attended" && r.status==="accepted" && !!r.starts_at && new Date(r.starts_at).getTime()>=currentTime);
  const playerPlayed = registrations.filter(r=>r.attendance_status==="attended");
  const playerOtherRequests = registrations.filter(r=>r.attendance_status!=="attended" && !(r.status==="accepted" && !!r.starts_at && new Date(r.starts_at).getTime()>=Date.now()));

  return <main className="shell">
    <header className="top"><a className="brand" href="/">Place D Jeux <span>By Fabulis</span></a><div className="top-actions"><span className="pill">{profile.role==="admin"?"Administrateur":profile.role==="gm"?"Maître du jeu":"Joueur"} · {profile.display_name}</span><button className="btn secondary small" onClick={logout}>Déconnexion</button></div></header>
    <div className="dashboard-head"><div><div className="eyebrow">Espace personnel</div><h1>Bienvenue, {profile.display_name}</h1><p className="muted">Voici les sessions et les actions disponibles selon ton rôle.</p></div></div>
    {profile.role!=="admin"&&notice&&<div className="notice">{notice}</div>}{profile.role!=="admin"&&error&&<div className="error">{error}</div>}

    {profile.role==="player"&&<>
      <h2 className="section-title">Scénarios et tables ouvertes</h2>
      <div className="grid">
        {playerOpenTables.length===0&&<div className="card"><p>Aucune table ouverte pour le moment. Reviens bientôt !</p></div>}
        {playerOpenTables.map(t=><article className="card" key={t.id}><div className="eyebrow">{t.game_dates?.title||"Date à confirmer"}</div><h3>{t.scenario_title}</h3><p>{t.system_name||"Système non précisé"}</p><p><b>Niveau :</b> {t.level==="beginner"?"Débutant":t.level==="first_experience"?"Une première expérience est souhaitée":"Expert"} · <b>Format :</b> {t.format==="campaign"?"Campagne":"One-shot"}{t.format==="campaign"&&t.expected_sessions?" · "+t.expected_sessions+" sessions prévues":""}</p><p>{t.description||"Aucune description supplémentaire."}</p><div className="card-meta"><span>{t.seats_remaining!==undefined?`${t.seats_remaining} place(s) restante(s) sur ${t.capacity}`:`Capacité : ${t.capacity} joueurs`}</span><span>{t.game_dates?.starts_at?new Date(t.game_dates.starts_at).toLocaleString("fr-FR"):"Date à confirmer"}</span></div><button className="btn" disabled={busy||t.status!=="open"||(t.seats_remaining!==undefined&&(t.seats_remaining ?? 0)<=0)||!!registrationForTable(t.id)} onClick={()=>register(t.id)}>{registrationForTable(t.id)?registrationLabel(registrationForTable(t.id)!.status):"Demander une place"}</button></article>)}
      </div>
      <h2 className="section-title">Parties à venir</h2>
      <div className="card">{playerUpcoming.length===0?<p>Aucune partie à venir confirmée.</p>:playerUpcoming.map(r=><div className="list-row" key={r.id}><div><b>{r.scenario_title||"Scénario indisponible"}</b><p>{r.game_date_title||"Date non précisée"}</p><p>{r.starts_at?new Date(r.starts_at).toLocaleString("fr-FR"):"Horaire à confirmer"}{r.location?" · "+r.location:" · Lieu à confirmer"}</p></div><span className="status">Inscription acceptée</span></div>)}</div>
      <h2 className="section-title">Parties déjà jouées</h2>
      <div className="card">{playerPlayed.length===0?<p>Aucune participation enregistrée pour le moment.</p>:playerPlayed.map(r=><div className="list-row" key={r.id}><div><b>{r.scenario_title||"Scénario indisponible"}</b><p>{r.game_date_title||"Date non précisée"}</p><p>{r.starts_at?new Date(r.starts_at).toLocaleString("fr-FR"):"Horaire à confirmer"}{r.location?" · "+r.location:""}</p></div><span className="status">Présent</span></div>)}</div>
      <h2 className="section-title">Mes autres demandes</h2>
      <div className="card">{playerOtherRequests.length===0?<p>Aucune autre demande.</p>:playerOtherRequests.map(r=><div className="list-row" key={r.id}><div><b>{r.scenario_title||"Scénario indisponible"}</b><p>{r.game_date_title||"Date non précisée"}</p><p>{r.starts_at?new Date(r.starts_at).toLocaleString("fr-FR"):"Horaire à confirmer"}{r.location?" · "+r.location:" · Lieu à confirmer"}</p></div><span className="status">{r.attendance_status==="no_show"?"Absent":registrationLabel(r.status)}</span></div>)}</div>
    </>}

    {profile.role==="gm"&&<>
      <h2 className="section-title">Proposer une partie</h2>
      <form className="card form" onSubmit={createProposal}>
        <label>Nom du scénario<input required value={scenario} onChange={e=>setScenario(e.target.value)} placeholder="La crypte des brumes"/></label>
        <div className="two-col"><label>Système de jeu<input value={system} onChange={e=>setSystem(e.target.value)} placeholder="D&D 5e, Cthulhu…"/></label><label>Date planifiée<select required value={proposalDate} onChange={e=>setProposalDate(e.target.value)}><option value="">Choisir une date créée par l'administrateur</option>{futureDates.map(d=><option key={d.id} value={d.id}>{d.title} — {new Date(d.starts_at).toLocaleString("fr-FR")}{d.location?" · "+d.location:""}</option>)}</select></label></div>
        <div className="two-col proposal-fields">
          <label>Nombre maximum de joueurs<input type="number" min="1" max="12" required value={capacity} onChange={e=>setCapacity(e.target.value)}/></label>
          <div className="choice-group">
            <span className="field-label">Niveau recommandé</span>
            <div className="choice-buttons">{[{value:"beginner",label:"Débutant"},{value:"first_experience",label:"Une première expérience est souhaitée"},{value:"expert",label:"Expert"}].map(o=><button key={o.value} type="button" className={level===o.value?"btn small":"btn secondary small"} aria-pressed={level===o.value} onClick={()=>setLevel(o.value as typeof level)}>{o.label}</button>)}</div>
          </div>
          <div className="choice-group">
            <span className="field-label">Format de la partie</span>
            <div className="choice-buttons">
              <button type="button" className={format==="one_shot"?"btn small":"btn secondary small"} aria-pressed={format==="one_shot"} onClick={()=>setFormat("one_shot")}>One-shot</button>
              <button type="button" className={format==="campaign"?"btn small":"btn secondary small"} aria-pressed={format==="campaign"} onClick={()=>setFormat("campaign")}>Campagne</button>
            </div>
          </div>
          {format==="campaign"&&<label>Nombre de sessions attendues<input type="number" min="2" max="100" required value={expectedSessions} onChange={e=>setExpectedSessions(e.target.value)}/></label>}
          <label className="proposal-description">Description<textarea value={description} onChange={e=>setDescription(e.target.value)} placeholder="Pitch, ambiance, niveau requis…"/></label>
        </div>
        <button className="btn" disabled={busy||dates.length===0||!proposalDate}>Envoyer la proposition</button>
        {futureDates.length===0&&<p className="muted">Aucune date future n'est planifiée pour le moment. Contacte l'administrateur pour qu'il en crée une.</p>}
      </form>
      <p className="muted">Tes propositions restent en attente jusqu'à validation par l'administrateur.</p>
      <h2 className="section-title">Participer à une autre table</h2>
      <p className="muted">Tu peux t'inscrire comme joueur à une date où tu n'es pas déjà MJ.</p>
      <div className="grid">
        {gmOpenTables.length===0&&<div className="card"><p>Aucune autre table ouverte sur une date disponible.</p></div>}
        {gmOpenTables.map(t=>{const myRegistration=registrationForTable(t.id);return <article className="card" key={t.id}>
          <div className="eyebrow">{t.game_dates?.title||"Date à confirmer"}</div><h3>{t.scenario_title}</h3>
          <p>{t.system_name||"Système non précisé"} · {t.format==="campaign"?"Campagne":"One-shot"}</p>
          <p>{t.game_dates?.starts_at?new Date(t.game_dates.starts_at).toLocaleString("fr-FR"):"Horaire à confirmer"}{t.game_dates?.location?" · "+t.game_dates.location:""}</p>
          <p>{t.seats_remaining} place(s) restante(s) sur {t.capacity}</p>
          <button className="btn" disabled={busy||!!myRegistration||(t.seats_remaining??0)<=0} onClick={()=>register(t.id)}>{myRegistration?registrationLabel(myRegistration.status):"Demander une place"}</button>
        </article>;})}
      </div>
      <h2 className="section-title">Mes inscriptions comme joueur</h2>
      <div className="card">{registrations.length===0?<p>Aucune inscription à une table comme joueur.</p>:registrations.map(r=><div className="list-row" key={r.id}><div><b>{r.scenario_title||"Table"}</b><p>{r.game_date_title||"Date non précisée"} · {r.starts_at?new Date(r.starts_at).toLocaleString("fr-FR"):"Horaire à confirmer"}</p></div><span className="status">{registrationLabel(r.status)}</span></div>)}</div>
      <h2 className="section-title">Joueurs de mes tables</h2>
      <div className="card">{roster.length===0?<p>Aucun joueur inscrit sur tes tables pour le moment.</p>:roster.map(r=><div className="list-row" key={r.registration_id}><div><b>{r.player_name}</b><p>{r.scenario_title}</p><p>{r.game_date} · {r.game_starts_at?new Date(r.game_starts_at).toLocaleString("fr-FR"):"Horaire à confirmer"}{r.game_location?" · "+r.game_location:" · Lieu à confirmer"}</p></div><span className="status">{registrationLabel(r.status)}</span></div>)}</div>
    </>}

    {profile.role==="admin"&&<>
      <section id="admin-join-tables">
        <h2 className="section-title">S'inscrire à une table</h2>
        <p className="muted">Tu peux participer comme joueur aux dates où tu n'es pas MJ d'une table validée.</p>
        <div className="grid">
          {adminOpenTables.length===0&&<div className="card"><p>Aucune table ouverte pour le moment.</p></div>}
          {adminOpenTables.map(t=><article className="card" key={t.id}>
            <div className="eyebrow">{t.game_dates?.title||"Date à confirmer"}</div><h3>{t.scenario_title}</h3>
            <p>{t.system_name||"Système non précisé"} · {t.format==="campaign"?"Campagne":"One-shot"}</p>
            <p>{t.game_dates?.starts_at?new Date(t.game_dates.starts_at).toLocaleString("fr-FR"):"Horaire à confirmer"}{t.game_dates?.location?" · "+t.game_dates.location:""}</p>
            <p>{t.seats_remaining} place(s) restante(s) sur {t.capacity}</p>
            <button className="btn" disabled={busy||(t.seats_remaining ?? 0)<=0||!!registrationForTable(t.id)} onClick={()=>register(t.id)}>{registrationForTable(t.id)?registrationLabel(registrationForTable(t.id)!.status):"Demander une place"}</button>
          </article>)}
        </div>
      </section>
    </>}
    {profile.role==="admin"&&<>
      <details className="card admin-menu">
        <summary>☰ Menu administration</summary>
        <nav className="admin-menu-links">
          <a href="#admin-presenter" onClick={e=>{e.currentTarget.closest("details")?.removeAttribute("open");}}>Présenter une partie</a>
          <a href="#admin-join-tables" onClick={e=>{e.currentTarget.closest("details")?.removeAttribute("open");}}>S’inscrire à une table</a>
          <a href="#admin-users" onClick={e=>{e.currentTarget.closest("details")?.removeAttribute("open");}}>Gestion des utilisateurs</a>
          <a href="#admin-dates" onClick={e=>{e.currentTarget.closest("details")?.removeAttribute("open");}}>Dates de jeu</a>
          <a href="#admin-proposals" onClick={e=>{e.currentTarget.closest("details")?.removeAttribute("open");}}>Propositions des MJ</a>
          <a href="#admin-create-table" onClick={e=>{e.currentTarget.closest("details")?.removeAttribute("open");}}>Créer une table</a>
          <a href="#admin-tables" onClick={e=>{e.currentTarget.closest("details")?.removeAttribute("open");}}>Tables par date</a>
          <a href="#admin-registrations" onClick={e=>{e.currentTarget.closest("details")?.removeAttribute("open");}}>Demandes et affectations</a>
          <a href="#admin-rotation" onClick={e=>{e.currentTarget.closest("details")?.removeAttribute("open");}}>Suggestions de rotation</a>
          <a href="#admin-roster" onClick={e=>{e.currentTarget.closest("details")?.removeAttribute("open");}}>Joueurs des tables</a>
          <a href="#admin-player-summary" onClick={e=>{e.currentTarget.closest("details")?.removeAttribute("open");}}>Synthèse des participations</a>
          <a href="#admin-history" onClick={e=>{e.currentTarget.closest("details")?.removeAttribute("open");}}>Historique</a>
          <a href="#admin-planned-dates" onClick={e=>{e.currentTarget.closest("details")?.removeAttribute("open");}}>Dates planifiées</a>
        </nav>
      </details>
      <section id="admin-presenter">
        <h2 className="section-title">Présenter une partie</h2>
      <form className="card form" onSubmit={createProposal}>
        <label>Nom du scénario<input required value={scenario} onChange={e=>setScenario(e.target.value)} placeholder="La crypte des brumes"/></label>
        <div className="two-col"><label>Système de jeu<input value={system} onChange={e=>setSystem(e.target.value)} placeholder="D&D 5e, Cthulhu…"/></label><label>Date planifiée<select required value={proposalDate} onChange={e=>setProposalDate(e.target.value)}><option value="">Choisir une date créée par l'administrateur</option>{futureDates.map(d=><option key={d.id} value={d.id}>{d.title} — {new Date(d.starts_at).toLocaleString("fr-FR")}{d.location?" · "+d.location:""}</option>)}</select></label></div>
        <div className="two-col proposal-fields">
          <label>Nombre maximum de joueurs<input type="number" min="1" max="12" required value={capacity} onChange={e=>setCapacity(e.target.value)}/></label>
          <div className="choice-group">
            <span className="field-label">Niveau recommandé</span>
            <div className="choice-buttons">{[{value:"beginner",label:"Débutant"},{value:"first_experience",label:"Une première expérience est souhaitée"},{value:"expert",label:"Expert"}].map(o=><button key={o.value} type="button" className={level===o.value?"btn small":"btn secondary small"} aria-pressed={level===o.value} onClick={()=>setLevel(o.value as typeof level)}>{o.label}</button>)}</div>
          </div>
          <div className="choice-group">
            <span className="field-label">Format de la partie</span>
            <div className="choice-buttons">
              <button type="button" className={format==="one_shot"?"btn small":"btn secondary small"} aria-pressed={format==="one_shot"} onClick={()=>setFormat("one_shot")}>One-shot</button>
              <button type="button" className={format==="campaign"?"btn small":"btn secondary small"} aria-pressed={format==="campaign"} onClick={()=>setFormat("campaign")}>Campagne</button>
            </div>
          </div>
          {format==="campaign"&&<label>Nombre de sessions attendues<input type="number" min="2" max="100" required value={expectedSessions} onChange={e=>setExpectedSessions(e.target.value)}/></label>}
          <label className="proposal-description">Description<textarea value={description} onChange={e=>setDescription(e.target.value)} placeholder="Pitch, ambiance, niveau requis…"/></label>
        </div>
        <button className="btn" disabled={busy||dates.length===0||!proposalDate}>Envoyer la proposition</button>
        {dates.length===0&&<p className="muted">Aucune date future n'est planifiée pour le moment. Contacte l'administrateur pour qu'il en crée une.</p>}
      </form>
        <p className="muted">Ta proposition sera enregistrée comme celle d’un MJ et apparaîtra dans les propositions à valider.</p>
      </section>
      <h2 id="admin-users" className="section-title">Gestion des utilisateurs</h2>
      <form className="card form" onSubmit={inviteUser}>
        <p className="muted">Envoie une invitation sécurisée. La personne choisira elle-même son mot de passe.</p>
        <div className="two-col">
          <label>Nom affiché<input required minLength={2} maxLength={60} value={inviteName} onChange={e=>setInviteName(e.target.value)} placeholder="Prénom ou pseudonyme"/></label>
          <label>Adresse e-mail<input required type="email" value={inviteEmail} onChange={e=>setInviteEmail(e.target.value)} placeholder="personne@exemple.fr"/></label>
        </div>
        <label>Rôle à attribuer<select value={inviteRole} onChange={e=>setInviteRole(e.target.value as "gm"|"admin"|"player")}>
          <option value="gm">Maître du jeu</option><option value="admin">Administrateur</option><option value="player">Joueur</option>
        </select></label>
        <button className="btn" disabled={busy||!inviteName.trim()||!inviteEmail.trim()}>Envoyer l'invitation</button>
      </form>
      <div className="card"><h3>Comptes existants</h3>
        {users.map(u=><div className="list-row" key={u.id}><div><b>{u.display_name}</b><p>{u.email||"E-mail non renseigné"}</p><p className={u.is_locked?"user-lock-status is-locked":"user-lock-status"}>{u.is_locked?"Compte verrouillé":"Compte actif"}</p></div>
          <div className="actions">
            <select aria-label={"Statut d'adhésion de "+u.display_name} value={u.is_member===null?"":String(u.is_member)} disabled={busy} onChange={e=>changeMembership(u.id,e.target.value)}>
              <option value="">Adhésion à renseigner</option><option value="true">Adhérent</option><option value="false">Non adhérent</option>
            </select>
            <select aria-label={"Rôle de "+u.display_name} value={u.role} disabled={busy||u.id===profile.id||u.is_locked} onChange={e=>changeUserRole(u.id,e.target.value as "player"|"gm"|"admin")}>
              <option value="player">Joueur</option><option value="gm">MJ</option><option value="admin">Admin</option>
            </select>
            {u.id!==profile.id&&<button type="button" className={u.is_locked?"btn small":"btn secondary small"} disabled={busy} onClick={()=>lockUser(u.id,!u.is_locked)}>{u.is_locked?"Déverrouiller":"Verrouiller"}</button>}
          </div></div>)}
        <p className="muted">Tu ne peux pas verrouiller ton propre compte ni le dernier administrateur actif. Le verrouillage déconnecte l'utilisateur et bloque ses prochaines connexions.</p>
      </div>
      <h2 id="admin-dates" className="section-title">Créer une date de jeu</h2>
      <form className="card form" onSubmit={createDate}>
        <label>Nom de l'événement<input required value={dateTitle} onChange={e=>setDateTitle(e.target.value)} placeholder="Soirée JDR de décembre"/></label>
        <div className="two-col"><label>Heure de début<input lang="fr-FR" type="datetime-local" required value={dateAt} onChange={e=>setDateAt(e.target.value)}/></label><label>Heure de fin<input lang="fr-FR" type="datetime-local" required min={dateAt || undefined} value={dateEndAt} onChange={e=>setDateEndAt(e.target.value)}/></label></div>
        <label>Lieu<input value={dateLocation} onChange={e=>setDateLocation(e.target.value)} placeholder="Salle, adresse ou en ligne"/></label>
        <label>Référent de l’association<input required maxLength={100} value={dateReferent} onChange={e=>setDateReferent(e.target.value)} placeholder="Nom et prénom du référent"/></label>
        <button className="btn" disabled={busy||!dateReferent.trim()}>Créer la date</button>
      </form>
      <h2 id="admin-proposals" className="section-title">Propositions des MJ</h2>
      <div className="grid">
        {proposals.length===0&&<div className="card"><p>Aucune proposition reçue.</p></div>}
        {proposals.map(p=><article className="card" key={p.id}><div className="eyebrow">{proposalStatusLabel(p.status)}</div><h3>{p.scenario_title}</h3><p>{p.system_name||"Système non précisé"} · MJ : {p.gm?.display_name||"MJ"}</p><p>{new Date(p.preferred_date).toLocaleString("fr-FR")} · {p.max_players} places max.</p><p><b>Niveau :</b> {p.level==="beginner"?"Débutant":p.level==="first_experience"?"Une première expérience est souhaitée":"Expert"} · <b>Format :</b> {p.format==="campaign"?"Campagne":"One-shot"}{p.format==="campaign"&&p.expected_sessions?" · "+p.expected_sessions+" sessions prévues":""}</p>{p.status==="pending"&&<div className="actions">{futureDates.some(d=>new Date(d.starts_at).getTime()===new Date(p.preferred_date).getTime())?<button className="btn" disabled={busy} onClick={()=>reviewProposal(p.id,"approved")}>Valider</button>:<span className="status">Date passée, annulée ou indisponible — validation impossible</span>}<button className="btn secondary" disabled={busy} onClick={()=>reviewProposal(p.id,"rejected")}>Refuser</button></div>}</article>)}
      </div>
      <h2 id="admin-create-table" className="section-title">Créer une table à partir d'une proposition validée</h2>
      <form className="card form" onSubmit={createTable}>
        <label>Proposition MJ validée
          <select required value={tableProposal} onChange={e=>setTableProposal(e.target.value)}>
            <option value="">Choisir une proposition</option>
            {proposals.filter(p=>p.status==="approved"&&futureDates.some(d=>new Date(d.starts_at).getTime()===new Date(p.preferred_date).getTime())&&!tables.some(t=>t.proposal_id===p.id)).map(p=><option key={p.id} value={p.id}>{p.scenario_title} — {p.gm?.display_name||"MJ"}</option>)}
          </select>
        </label>
        <div className="two-col">
          <label>Date de l'événement
            <select required value={selectedDate} onChange={e=>setSelectedDate(e.target.value)}>
              <option value="">Choisir une date</option>
              {futureDates.map(d=><option key={d.id} value={d.id}>{d.title} — {new Date(d.starts_at).toLocaleString("fr-FR")}</option>)}
            </select>
          </label>
          <div className="field-summary">
            <span className="field-label">Capacité de la table</span>
            <strong>{proposals.find(p=>p.id===tableProposal)?.max_players ?? "—"} joueurs</strong>
            <p className="muted">Reprise automatiquement de la capacité indiquée par le MJ dans sa proposition.</p>
          </div>
        </div>
        <button className="btn" disabled={busy}>Créer la table et ouvrir les inscriptions</button>
      </form>
      <h2 id="admin-tables" className="section-title">Tables par date</h2>
      <div className="card form">
        <label>Afficher les tables de la date
          <select value={overviewDate} onChange={e=>setOverviewDate(e.target.value)}>
            <option value="">Choisir une date</option>
            {dates.map(d=><option key={d.id} value={d.id}>{d.title} — {new Date(d.starts_at).toLocaleString("fr-FR")}</option>)}
          </select>
        </label>
        {overviewDate&&(()=>{
          const dayTables=tables.filter(t=>t.game_date_id===overviewDate);
          return dayTables.length===0?<p>Aucune table créée pour cette date.</p>:<div className="grid">{dayTables.map(t=><article className="card" key={t.id}><div className="eyebrow">{tableStatusLabel(t.status,t.game_dates?.starts_at)}</div><h3>{t.scenario_title}</h3><p>{t.system_name||"Système non précisé"} · {t.capacity} places</p><p>{t.gm?.display_name||"MJ"} · {t.format==="campaign"?"Campagne":"One-shot"} · {t.level==="beginner"?"Débutant":t.level==="first_experience"?"Une première expérience est souhaitée":"Expert"}</p><p><b>Référent de l’association :</b> {dates.find(d=>d.id===overviewDate)?.referent||"Non renseigné"}</p><div className="table-roster"><b>Joueurs de cette table</b>{roster.filter(r=>r.table_id===t.id).length===0?<p className="muted">Aucune inscription pour le moment.</p>:roster.filter(r=>r.table_id===t.id).map(r=><div className="list-row" key={r.registration_id}><span>{r.player_name}</span><span className="status">{r.status==="accepted"?"Accepté":r.status==="requested"?"En attente":r.status==="rejected"?"Refusé":r.status==="waitlisted"?"Liste d'attente":r.status}</span></div>)}</div></article>)}</div>;
        })()}
      </div>
      <h2 id="admin-registrations" className="section-title">Demandes et affectations des joueurs</h2>
      <div className="card">
        {registrations.length===0?<p>Aucune demande pour le moment.</p>:registrations.map(r=><div className="list-row" key={r.id}>
          <div><b>{r.player_name}</b><p>{r.table_name} · {r.game_date} · {registrationLabel(r.status)}</p></div>
          <div className="actions">
            {r.status==="requested"&&<>{r.starts_at&&new Date(r.starts_at).getTime()>currentTime?<><button className="btn small" disabled={busy} onClick={()=>decide(r.id,"accepted")}>Accepter</button><button className="btn secondary small" disabled={busy} onClick={()=>decide(r.id,"waitlisted")}>Liste d'attente</button></>:<span className="status">Date passée — acceptation fermée</span>}<button className="btn secondary small" disabled={busy} onClick={()=>decide(r.id,"rejected")}>Refuser</button></>}
            {r.status==="accepted"&&(r.starts_at&&new Date(r.starts_at).getTime()<=currentTime?<><button className="btn small" disabled={busy} onClick={()=>markAttendance(r.id,"attended")}>Présent</button><button className="btn secondary small" disabled={busy} onClick={()=>markAttendance(r.id,"no_show")}>Absent</button></>:<span className="status">Pointage disponible à partir du début</span>)}
          </div>
        </div>)}
      </div>
      <h2 id="admin-rotation" className="section-title">Suggestions de rotation</h2>
      <div className="card form">
        <label>Choisir une table
          <select value={rotationTable} onChange={e=>loadRotation(e.target.value)}>
            <option value="">Sélectionner une table</option>
            {tables.map(t=><option key={t.id} value={t.id}>{t.scenario_title}</option>)}
          </select>
        </label>
        {rotation.length>0&&rotation.map((r:any,i)=><div className="list-row" key={r.player_id}>
          <div><b>{i+1}. {r.player_name}</b><p>{r.attended_count} participation(s) · Dernière participation : {r.last_attended_at?new Date(r.last_attended_at).toLocaleDateString("fr-FR"):"Jamais"} · {r.rejected_last_time?"Refusé à la dernière session": "Pas de refus lors de la dernière session"}</p></div>
          <span className="status">Priorité {r.priority_label}</span>
        </div>)}
        {rotationTable&&rotation.length===0&&<p>Aucune demande en attente sur cette table.</p>}
      </div>
      <h2 id="admin-roster" className="section-title">Joueurs des tables (espace privé)</h2>
      <div className="card">
        {roster.length===0?<p>Aucun joueur affecté pour le moment.</p>:roster.map(r=><div className="list-row" key={r.registration_id}><div><b>{r.player_name}</b><p>{r.scenario_title} · {r.game_date}</p></div><span className="status">{r.status}</span></div>)}
      </div>
      <h2 id="admin-player-summary" className="section-title">Synthèse des participations par joueur</h2>
      <div className="card form">
        <label>Choisir un joueur
          <select value={selectedPlayerId} onChange={e=>setSelectedPlayerId(e.target.value)}>
            <option value="">Sélectionner un joueur</option>
            {users.filter(u=>history.some(h=>h.player_id===u.id)).sort((a,b)=>a.display_name.localeCompare(b.display_name,"fr")).map(u=><option key={u.id} value={u.id}>{u.display_name}</option>)}
          </select>
        </label>
        {selectedPlayerId&&(()=>{
          const playerEvents=history.filter(h=>h.player_id===selectedPlayerId);
          const uniqueEvents=(action:string)=>{const seen=new Set<string>();return playerEvents.filter(h=>h.action===action&&h.registration_id&&!seen.has(h.registration_id)&&!!seen.add(h.registration_id));};
          const acceptedEvents=uniqueEvents("accepted");
          const attendedEvents=uniqueEvents("attended");
          const rejectedEvents=uniqueEvents("rejected");
          const latest=(items:HistoryEntry[])=>[...items].sort((a,b)=>new Date(b.game_starts_at||b.occurred_at).getTime()-new Date(a.game_starts_at||a.occurred_at).getTime())[0];
          const lastAccepted=latest(acceptedEvents);
          const lastAttended=latest(attendedEvents);
          const selectedUser=users.find(u=>u.id===selectedPlayerId);
          return <div className="player-summary">
            <h3>{selectedUser?.display_name||"Joueur"}</h3>
            <div className="grid">
              <div className="field-summary"><span className="field-label">Places acceptées</span><strong>{acceptedEvents.length}</strong></div>
              <div className="field-summary"><span className="field-label">Parties réellement jouées</span><strong>{attendedEvents.length}</strong></div>
              <div className="field-summary"><span className="field-label">Refus</span><strong>{rejectedEvents.length}</strong></div>
            </div>
            <div className="list-row"><div><b>Dernière place acceptée</b><p>{lastAccepted?((lastAccepted.date_title||"Date inconnue")+" · "+(lastAccepted.scenario_title||"Table")+" · "+new Date(lastAccepted.game_starts_at||lastAccepted.occurred_at).toLocaleDateString("fr-FR")):"Aucune place acceptée enregistrée"}</p></div></div>
            <div className="list-row"><div><b>Dernière partie réellement jouée</b><p>{lastAttended?((lastAttended.date_title||"Date inconnue")+" · "+(lastAttended.scenario_title||"Table")+" · "+new Date(lastAttended.game_starts_at||lastAttended.occurred_at).toLocaleDateString("fr-FR")):"Aucune présence enregistrée"}</p></div></div>
            <h3>Historique détaillé</h3>
            {playerEvents.length===0?<p>Aucun historique disponible.</p>:playerEvents.map(h=><div className="list-row" key={h.id}><div><b>{h.action==="accepted"?"Accepté":h.action==="attended"?"Présent":h.action==="no_show"?"Absent":h.action==="rejected"?"Refusé":h.action==="requested"?"Demande envoyée":h.action==="waitlisted"?"Liste d'attente":h.action==="cancelled"?"Annulé (date)":h.action}</b><p>{h.scenario_title||"Table supprimée ou inconnue"} · {h.date_title||"Date inconnue"} · {new Date(h.game_starts_at||h.occurred_at).toLocaleDateString("fr-FR")}{h.gm_name?" · MJ : "+h.gm_name:""}{h.reason?" · "+h.reason:""}</p></div></div>)}
          </div>;
        })()}
      </div>
      <h2 id="admin-history" className="section-title">Historique des décisions et présences</h2>
      <div className="card">
        {history.length===0?<p>Aucun événement enregistré pour le moment.</p>:history.map(h=><div className="list-row" key={h.id}>
          <div><b>{h.player_name} · {h.action}</b><p>{h.scenario_title||"Table"} · {h.date_title||"Date"} · {new Date(h.occurred_at).toLocaleString("fr-FR")}{h.reason?" · "+h.reason:""}</p></div>
        </div>)}
      </div>
      <h2 id="admin-planned-dates" className="section-title">Dates planifiées</h2>
      <div className="card">{dates.length===0?<p>Aucune date planifiée.</p>:dates.map(d=><div key={d.id} className="planned-date-item"><div className="list-row"><div><b>{d.title}</b><p>{new Date(d.starts_at).toLocaleString("fr-FR")} – {new Date(d.ends_at).toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"})} · {d.location||"Lieu à préciser"} · Référent : {d.referent||"Non renseigné"}</p></div><div className="actions">{d.status==="cancelled"?<span className="status">Date annulée</span>:<><button type="button" className="btn secondary small" disabled={busy} onClick={()=>startEditDate(d)}>Modifier</button>{new Date(d.ends_at).getTime()<=currentTime?<span className="status">Événement terminé</span>:<button type="button" className="btn secondary small" disabled={busy} onClick={()=>cancelDate(d)}>Annuler la date</button>}</>}</div></div>{editingDateId===d.id&&<form className="card form" onSubmit={saveDate}><label>Nom de l’événement<input required value={editDateTitle} onChange={e=>setEditDateTitle(e.target.value)}/></label>{new Date(d.ends_at).getTime()<=currentTime&&<p className="muted">Événement terminé : les horaires sont verrouillés. Tu peux encore modifier le titre, le lieu et le référent.</p>}<div className="two-col"><label>Début<input type="datetime-local" required disabled={new Date(d.ends_at).getTime()<=currentTime} value={editDateAt} onChange={e=>setEditDateAt(e.target.value)}/></label><label>Fin<input type="datetime-local" required disabled={new Date(d.ends_at).getTime()<=currentTime} min={editDateAt||undefined} value={editDateEndAt} onChange={e=>setEditDateEndAt(e.target.value)}/></label></div><label>Lieu<input value={editDateLocation} onChange={e=>setEditDateLocation(e.target.value)} placeholder="Salle, adresse ou en ligne"/></label><label>Référent de l’association<input required maxLength={100} value={editDateReferent} onChange={e=>setEditDateReferent(e.target.value)} placeholder="Nom et prénom du référent"/></label><div className="actions"><button className="btn" disabled={busy||!editDateReferent.trim()}>Enregistrer</button><button type="button" className="btn secondary" disabled={busy} onClick={()=>setEditingDateId("")}>Fermer</button></div></form>}</div>)}</div>
    </>}
    {profile.role==="admin"&&(notice||error)&&<div className="admin-feedback-backdrop" role="presentation" onClick={()=>{setNotice("");setError("");}}>
      <section className="admin-feedback-modal" role="dialog" aria-modal="true" aria-labelledby="admin-feedback-title" onClick={e=>e.stopPropagation()}>
        <div className={error?"admin-feedback-icon is-error":"admin-feedback-icon"}>{error?"!":"✓"}</div>
        <h2 id="admin-feedback-title">{error?"Une erreur est survenue":"Action effectuée"}</h2>
        <p>{error||notice}</p>
        <button className="btn" onClick={()=>{setNotice("");setError("");}}>Fermer</button>
      </section>
    </div>}
    <footer className="footer">Place D Jeux By Fabulis · Les décisions d'affectation restent manuelles.</footer>
  </main>;
}
