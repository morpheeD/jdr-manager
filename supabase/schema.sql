-- JDR Manager : schéma PostgreSQL / Supabase
-- À exécuter une seule fois dans le SQL Editor d'un projet neuf.
create extension if not exists pgcrypto;

create type public.app_role as enum ('player','gm','admin');
create type public.proposal_status as enum ('pending','approved','rejected');
create type public.registration_status as enum ('requested','accepted','waitlisted','rejected','cancelled');
create type public.session_status as enum ('planning','open','full','completed','cancelled');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  email text,
  role public.app_role not null default 'player',
  is_member boolean default null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  is_locked boolean not null default false
);

create table public.game_dates (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  location text,
  referent text,
  notes text,
  status public.session_status not null default 'planning',
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  constraint game_dates_end_after_start check (ends_at > starts_at)
);

create table public.gm_proposals (
  id uuid primary key default gen_random_uuid(),
  gm_id uuid not null references public.profiles(id),
  preferred_date timestamptz not null,
  scenario_title text not null,
  system_name text,
  description text,
  max_players integer not null check (max_players between 1 and 12),
  duration_minutes integer check (duration_minutes is null or duration_minutes > 0),
  level text not null default 'beginner' check (level in ('beginner','first_experience','expert')),
  format text not null default 'one_shot' check (format in ('one_shot','campaign')),
  expected_sessions integer check ((format = 'one_shot' and expected_sessions is null) or (format = 'campaign' and expected_sessions between 2 and 100)),
  status public.proposal_status not null default 'pending',
  admin_comment text,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.game_tables (
  id uuid primary key default gen_random_uuid(),
  game_date_id uuid not null references public.game_dates(id) on delete cascade,
  proposal_id uuid references public.gm_proposals(id),
  gm_id uuid not null references public.profiles(id),
  scenario_title text not null,
  system_name text,
  description text,
  capacity integer not null check (capacity between 1 and 12),
  level text not null default 'beginner' check (level in ('beginner','first_experience','expert')),
  format text not null default 'one_shot' check (format in ('one_shot','campaign')),
  expected_sessions integer check ((format = 'one_shot' and expected_sessions is null) or (format = 'campaign' and expected_sessions between 2 and 100)),
  status public.session_status not null default 'open',
  created_at timestamptz not null default now()
);

create table public.registrations (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null references public.game_tables(id) on delete cascade,
  player_id uuid not null references public.profiles(id),
  status public.registration_status not null default 'requested',
  player_note text,
  admin_note text,
  requested_at timestamptz not null default now(),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  unique(table_id, player_id)
);

create table public.assignment_history (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid references public.registrations(id) on delete set null,
  table_id uuid references public.game_tables(id) on delete set null,
  player_id uuid not null references public.profiles(id),
  action text not null check (action in ('requested','accepted','waitlisted','rejected','cancelled','moved','attended','no_show')),
  reason text,
  actor_id uuid references public.profiles(id),
  occurred_at timestamptz not null default now()
);

create index registrations_player_idx on public.registrations(player_id);
create index registrations_table_status_idx on public.registrations(table_id, status);
create index tables_date_idx on public.game_tables(game_date_id);
create index proposals_gm_status_idx on public.gm_proposals(gm_id, status);
create index history_player_date_idx on public.assignment_history(player_id, occurred_at desc);
create index if not exists assignment_history_actor_id_idx on public.assignment_history(actor_id);
create index if not exists assignment_history_table_id_idx on public.assignment_history(table_id);
create index if not exists game_dates_created_by_idx on public.game_dates(created_by);
create index if not exists game_tables_gm_id_idx on public.game_tables(gm_id);
create index if not exists game_tables_proposal_id_idx on public.game_tables(proposal_id);
create index if not exists gm_proposals_reviewed_by_idx on public.gm_proposals(reviewed_by);
create index if not exists registrations_decided_by_idx on public.registrations(decided_by);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles(id, display_name, email, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(coalesce(new.email,''),'@',1)),
    new.email,
    'player'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

create or replace function public.current_role()
returns public.app_role language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.current_role() = 'admin', false) $$;

create or replace function public.prevent_self_role_change()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.role is distinct from old.role and not public.is_admin() then
    raise exception 'Seul un administrateur peut modifier un rôle';
  end if;
  return new;
end;
$$;

create trigger protect_profile_role
before update on public.profiles
for each row execute procedure public.prevent_self_role_change();

alter table public.profiles enable row level security;
alter table public.game_dates enable row level security;
alter table public.gm_proposals enable row level security;
alter table public.game_tables enable row level security;
alter table public.registrations enable row level security;
alter table public.assignment_history enable row level security;

create policy "profiles read self or admin" on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select public.is_admin()));
create policy "profiles update self or admin" on public.profiles for update to authenticated
using (id = (select auth.uid()) or (select public.is_admin()))
with check (id = (select auth.uid()) or (select public.is_admin()));

create policy "dates visible to authenticated" on public.game_dates for select to authenticated
using ((select auth.uid()) is not null);
create policy "admin creates dates" on public.game_dates for insert to authenticated
with check ((select public.is_admin()));

create policy "proposals read owner or admin" on public.gm_proposals for select to authenticated
using (gm_id = (select auth.uid()) or (select public.is_admin()));
create policy "gm and admin create own proposals" on public.gm_proposals for insert to authenticated
with check (
  gm_id=(select auth.uid())
  and (select public.current_role()) in ('gm'::public.app_role,'admin'::public.app_role)
  and status='pending'::public.proposal_status
);

-- Les MJ ne peuvent proposer une partie que sur une date future
-- planifiée par un administrateur (statut planning ou open).
create or replace function public.validate_gm_proposal_date()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'rejected'::public.proposal_status then
    return new;
  end if;
  if not exists (
    select 1 from public.game_dates d
    where d.starts_at = new.preferred_date
      and d.status in ('planning'::public.session_status, 'open'::public.session_status)
      and d.starts_at > now()
  ) then
    raise exception 'Un MJ ne peut proposer ou faire valider une partie que sur une date future planifiée par un administrateur';
  end if;
  return new;
end;
$$;

create trigger gm_proposal_date_must_be_planned
before insert or update of preferred_date, status on public.gm_proposals
for each row execute function public.validate_gm_proposal_date();
revoke all on function public.validate_gm_proposal_date() from public, anon, authenticated;
create policy "admin review proposals" on public.gm_proposals for update to authenticated
using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "tables visible to owner gm or admin" on public.game_tables for select to authenticated
using ((select public.is_admin()) or gm_id=(select auth.uid()));
create policy "admin creates tables" on public.game_tables for insert to authenticated
with check ((select public.is_admin()));

create policy "registration visible to player gm or admin" on public.registrations for select to authenticated
using (
  player_id=(select auth.uid())
  or (select public.is_admin())
  or exists(select 1 from public.game_tables t where t.id=registrations.table_id and t.gm_id=(select auth.uid()))
);
create policy "players gms and admins request own seat" on public.registrations for insert to authenticated
with check (
  player_id=(select auth.uid())
  and (select public.current_role()) in ('player'::public.app_role,'gm'::public.app_role,'admin'::public.app_role)
  and status='requested'::public.registration_status
);
create policy "player cancels own request or admin manages" on public.registrations for update to authenticated
using (player_id=(select auth.uid()) or (select public.is_admin()))
with check (
  (player_id=(select auth.uid()) and status='cancelled'::public.registration_status)
  or (select public.is_admin())
);

create policy "history visible to owner or admin" on public.assignment_history for select to authenticated
using (player_id=(select auth.uid()) or (select public.is_admin()));
create policy "admin writes history" on public.assignment_history for insert to authenticated
with check ((select public.is_admin()));

-- Après création du premier compte, promouvoir manuellement l'administrateur :
-- update public.profiles set role = 'admin' where email = 'TON_EMAIL';

create or replace function public.log_registration_change()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  event_action text;
  event_player uuid;
  event_table uuid;
  event_id uuid;
begin
  if tg_op = 'INSERT' then
    event_action := 'requested';
    event_player := new.player_id;
    event_table := new.table_id;
    event_id := new.id;
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status then
    event_action := new.status::text;
    event_player := new.player_id;
    event_table := new.table_id;
    event_id := new.id;
  else
    return new;
  end if;
  insert into public.assignment_history(registration_id,table_id,player_id,action,actor_id)
  values(event_id,event_table,event_player,event_action,auth.uid());
  return new;
end;
$$;

create trigger registration_history_after_change
after insert or update on public.registrations
for each row execute procedure public.log_registration_change();

create policy "history no update" on public.assignment_history for update to authenticated using (false);
create policy "history no delete" on public.assignment_history for delete to authenticated using (false);

create or replace function public.enforce_table_capacity()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  max_seats integer;
  occupied integer;
begin
  if new.status = 'accepted' and (tg_op = 'INSERT' or old.status is distinct from 'accepted' or old.table_id is distinct from new.table_id) then
    select capacity into max_seats from public.game_tables where id = new.table_id for update;
    select count(*) into occupied from public.registrations
      where table_id = new.table_id and status = 'accepted'
      and (tg_op = 'INSERT' or id <> new.id);
    if occupied >= max_seats then
      raise exception 'Cette table a atteint sa capacité maximale (% places)', max_seats;
    end if;
  end if;
  return new;
end;
$$;

create trigger registrations_capacity_before_write
before insert or update of status,table_id on public.registrations
for each row execute procedure public.enforce_table_capacity();

create or replace function public.validate_table_gm()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles p
    where p.id=new.gm_id
      and p.role in ('gm'::public.app_role,'admin'::public.app_role)
      and coalesce(p.is_locked,false)=false
  ) then
    raise exception 'Le compte sélectionné doit être un MJ ou administrateur actif.';
  end if;
  return new;
end;
$$;
create trigger game_tables_validate_gm
before insert or update of gm_id on public.game_tables
for each row execute function public.validate_table_gm();
revoke all on function public.validate_table_gm() from public, anon, authenticated;

create or replace function public.validate_game_table_proposal_alignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  proposal_row record;
  date_row record;
  relationship_changed boolean;
begin
  if new.proposal_id is null then
    return new;
  end if;

  select p.gm_id,p.preferred_date,p.scenario_title,p.system_name,p.description,
         p.max_players,p.level,p.format,p.expected_sessions,p.status
    into proposal_row
  from public.gm_proposals p
  where p.id=new.proposal_id;
  if not found then
    raise exception 'La proposition liée à cette table est introuvable.';
  end if;
  if proposal_row.status <> 'approved'::public.proposal_status then
    raise exception 'Une table ne peut être créée qu’à partir d’une proposition validée.';
  end if;

  select d.starts_at,d.status into date_row
  from public.game_dates d
  where d.id=new.game_date_id;
  if not found or date_row.starts_at <> proposal_row.preferred_date then
    raise exception 'La date de la table doit correspondre à la date choisie dans la proposition du MJ.';
  end if;

  if tg_op='INSERT' then
    relationship_changed:=true;
  else
    relationship_changed:=
      new.proposal_id is distinct from old.proposal_id
      or new.game_date_id is distinct from old.game_date_id
      or new.gm_id is distinct from old.gm_id;
  end if;

  if relationship_changed
     and (date_row.starts_at <= now()
       or date_row.status not in ('planning'::public.session_status,'open'::public.session_status)) then
    raise exception 'Une table ne peut être créée ou déplacée que sur une date future et active.';
  end if;

  if new.gm_id is distinct from proposal_row.gm_id
     or new.scenario_title is distinct from proposal_row.scenario_title
     or new.system_name is distinct from proposal_row.system_name
     or new.description is distinct from proposal_row.description
     or new.capacity is distinct from proposal_row.max_players
     or new.level is distinct from proposal_row.level
     or new.format is distinct from proposal_row.format
     or new.expected_sessions is distinct from proposal_row.expected_sessions then
    raise exception 'Les informations de la table doivent correspondre à la proposition validée du MJ.';
  end if;
  return new;
end;
$$;
create trigger game_tables_match_approved_proposal
before insert or update of proposal_id,game_date_id,gm_id,scenario_title,system_name,description,capacity,level,format,expected_sessions
on public.game_tables
for each row execute function public.validate_game_table_proposal_alignment();
revoke all on function public.validate_game_table_proposal_alignment() from public, anon, authenticated;

create or replace function public.validate_game_date_future()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op='INSERT'
     and new.status in ('planning'::public.session_status,'open'::public.session_status)
     and new.starts_at<=now() then
    raise exception 'Une date de jeu active doit être strictement dans le futur.';
  end if;

  if tg_op='UPDATE' then
    if old.ends_at<=now()
       and (new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at) then
      raise exception 'Cette date est terminée : ses horaires ne peuvent plus être modifiés.';
    end if;
    if new.status in ('planning'::public.session_status,'open'::public.session_status)
       and (new.starts_at is distinct from old.starts_at or new.status is distinct from old.status)
       and new.starts_at<=now() then
      raise exception 'Une date de jeu active doit être strictement dans le futur.';
    end if;
    if new.status='cancelled'::public.session_status
       and old.status<>'cancelled'::public.session_status
       and old.ends_at<=now() then
      raise exception 'Cette date est terminée : son historique ne peut plus être annulé.';
    end if;
  end if;
  return new;
end;
$$;
create trigger game_dates_future_only
before insert or update of starts_at,ends_at,status on public.game_dates
for each row execute function public.validate_game_date_future();
revoke all on function public.validate_game_date_future() from public, anon, authenticated;

create or replace function public.validate_game_table_future_date()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  is_future_active_date boolean;
begin
  select exists (
    select 1 from public.game_dates d
    where d.id=new.game_date_id
      and d.status in ('planning'::public.session_status,'open'::public.session_status)
      and d.starts_at>now()
  ) into is_future_active_date;

  if tg_op='INSERT' and not is_future_active_date then
    raise exception 'Impossible de créer une table sur une date passée, commencée ou fermée.';
  end if;
  if tg_op='UPDATE'
     and (new.status in ('planning'::public.session_status,'open'::public.session_status,'full'::public.session_status)
          or new.game_date_id is distinct from old.game_date_id)
     and not is_future_active_date then
    raise exception 'Impossible de déplacer ou ouvrir une table sur une date passée, commencée ou fermée.';
  end if;
  return new;
end;
$$;
create trigger game_tables_future_date_only
before insert or update of game_date_id,status on public.game_tables
for each row execute function public.validate_game_table_future_date();
revoke all on function public.validate_game_table_future_date() from public, anon, authenticated;

create or replace function public.list_open_tables()
returns table (
  table_id uuid,
  scenario_title text,
  system_name text,
  description text,
  capacity integer,
  seats_taken bigint,
  seats_remaining bigint,
  session_title text,
  starts_at timestamptz,
  location text,
  level text,
  format text,
  expected_sessions integer
)
language sql stable security definer set search_path = public
as $$
  select t.id, t.scenario_title, t.system_name, t.description, t.capacity,
    count(r.id) filter (where r.status = 'accepted') as seats_taken,
    greatest(t.capacity - count(r.id) filter (where r.status = 'accepted'), 0) as seats_remaining,
    d.title, d.starts_at, d.location, t.level, t.format, t.expected_sessions
  from public.game_tables t
  join public.game_dates d on d.id = t.game_date_id
  left join public.registrations r on r.table_id = t.id
  where auth.uid() is not null
    and t.status = 'open'
    and d.status in ('planning','open')
    and d.starts_at > now()
  group by t.id,d.id
  order by d.starts_at asc;
$$;
grant execute on function public.list_open_tables() to authenticated;

-- Refuser toute nouvelle inscription sur une date passée ou une table fermée,
-- quel que soit le rôle qui tente l'opération.
create or replace function public.prevent_registration_for_past_game_date()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status not in ('requested'::public.registration_status,'accepted'::public.registration_status,'waitlisted'::public.registration_status) then
    return new;
  end if;
  if not exists (
    select 1 from public.game_tables t
    join public.game_dates d on d.id=t.game_date_id
    where t.id=new.table_id
      and t.status='open'::public.session_status
      and d.status in ('planning'::public.session_status,'open'::public.session_status)
      and d.starts_at>now()
  ) then
    raise exception 'Cette inscription ne peut pas être créée ou validée : la date est passée ou la table est fermée.';
  end if;
  return new;
end;
$$;

drop trigger if exists registrations_future_date_only on public.registrations;
create trigger registrations_future_date_only
before insert or update of table_id,status on public.registrations
for each row execute function public.prevent_registration_for_past_game_date();

revoke all on function public.prevent_registration_for_past_game_date() from public, anon, authenticated;


create or replace function public.list_private_roster()
returns table (
  registration_id uuid,
  table_id uuid,
  scenario_title text,
  player_name text,
  status text,
  requested_at timestamptz,
  game_date text,
  game_starts_at timestamptz,
  game_location text
)
language plpgsql
security definer
set search_path = public
as $
begin
  if auth.uid() is null or public.current_role() not in ('gm','admin') then
    raise exception 'Accès réservé aux MJ et administrateurs';
  end if;

  return query
  select r.id, t.id, t.scenario_title, p.display_name, r.status::text,
         r.requested_at, d.title, d.starts_at, d.location
  from public.registrations r
  join public.game_tables t on t.id = r.table_id
  join public.profiles p on p.id = r.player_id
  join public.game_dates d on d.id = t.game_date_id
  where public.is_admin() or t.gm_id = auth.uid()
  order by d.starts_at, t.scenario_title, r.requested_at;
end;
$$;
revoke all on function public.list_private_roster() from public, anon;
grant execute on function public.list_private_roster() to authenticated;

create or replace function public.admin_rotation_suggestions(target_table_id uuid)
returns table (
  player_id uuid,
  player_name text,
  attended_count bigint,
  last_attended_at timestamptz,
  rejected_last_time boolean,
  priority_label text,
  requested_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  target_date timestamptz;
  previous_date timestamptz;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Accès réservé aux administrateurs';
  end if;

  select d.starts_at into target_date
  from public.game_tables t join public.game_dates d on d.id=t.game_date_id
  where t.id=target_table_id;

  select max(d.starts_at) into previous_date
  from public.game_dates d where d.starts_at < target_date;

  return query
  with candidates as (
    select r.player_id, p.display_name,
      count(h.id) filter (where h.action='attended') as attended_count,
      max(hd.starts_at) filter (where h.action='attended') as last_attended_at,
      bool_or(h.action='rejected' and hd.starts_at=previous_date) as rejected_last_time,
      min(r.requested_at) as requested_at
    from public.registrations r
    join public.profiles p on p.id=r.player_id
    left join public.assignment_history h on h.player_id=r.player_id
    left join public.game_tables ht on ht.id=h.table_id
    left join public.game_dates hd on hd.id=ht.game_date_id
    where r.table_id=target_table_id and r.status in ('requested','waitlisted')
    group by r.player_id,p.display_name
  )
  select c.player_id,c.display_name,c.attended_count,c.last_attended_at,
    coalesce(c.rejected_last_time,false),
    case
      when coalesce(c.rejected_last_time,false) then 'Très haute'
      when c.attended_count=0 then 'Haute'
      when c.attended_count <= 2 then 'Moyenne'
      else 'Normale'
    end,
    c.requested_at
  from candidates c
  order by c.rejected_last_time desc, c.attended_count asc,
           c.last_attended_at asc nulls first, c.requested_at asc;
end;
$$;
revoke all on function public.admin_rotation_suggestions(uuid) from public, anon;
grant execute on function public.admin_rotation_suggestions(uuid) to authenticated;

revoke all on function public.list_open_tables() from public, anon;
grant execute on function public.list_open_tables() to authenticated;

drop policy if exists "tables visible authenticated" on public.game_tables;
create policy "tables visible to owner gm or admin" on public.game_tables for select
using (public.is_admin() or gm_id = auth.uid());

create unique index if not exists assignment_history_one_attendance_per_registration
on public.assignment_history(registration_id, action)
where action in ('attended','no_show');


-- Player and GM self-service history, including actual attendance.
create or replace function public.list_my_registrations_with_attendance()
returns table (
  id uuid,
  table_id uuid,
  status text,
  requested_at timestamptz,
  scenario_title text,
  game_date_title text,
  starts_at timestamptz,
  location text,
  attendance_status text
)
language sql
stable
security definer
set search_path = 'public'
as $$
  select r.id,r.table_id,r.status::text,r.requested_at,
         t.scenario_title,d.title,d.starts_at,d.location,
         (
           select ah.action
           from public.assignment_history ah
           where ah.registration_id=r.id
             and ah.action in ('attended','no_show')
           order by ah.occurred_at desc
           limit 1
         ) as attendance_status
  from public.registrations r
  join public.game_tables t on t.id=r.table_id
  join public.game_dates d on d.id=t.game_date_id
  where r.player_id=auth.uid()
  order by d.starts_at desc,r.requested_at desc;
$$;
revoke all on function public.list_my_registrations_with_attendance() from public, anon;
grant execute on function public.list_my_registrations_with_attendance() to authenticated;

create or replace function public.admin_update_game_date(
  target_game_date_id uuid,
  new_title text,
  new_starts_at timestamptz,
  new_ends_at timestamptz,
  new_location text,
  new_referent text
)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $$
declare
  v_old_starts_at timestamptz;
  v_old_ends_at timestamptz;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles
    where id=auth.uid() and role='admin' and coalesce(is_locked,false)=false
  ) then
    raise exception 'Accès réservé aux administrateurs actifs.';
  end if;
  if new_title is null or btrim(new_title)='' then
    raise exception 'Le nom de la date est obligatoire.';
  end if;
  if new_starts_at is null or new_ends_at is null or new_ends_at<=new_starts_at then
    raise exception 'L’heure de fin doit être postérieure à l’heure de début.';
  end if;

  select starts_at,ends_at into v_old_starts_at,v_old_ends_at
  from public.game_dates
  where id=target_game_date_id and status<>'cancelled'
  for update;
  if not found then raise exception 'Date introuvable ou déjà annulée.'; end if;

  if v_old_ends_at<=now()
     and (new_starts_at is distinct from v_old_starts_at or new_ends_at is distinct from v_old_ends_at) then
    raise exception 'Cette date est terminée : seuls le titre, le lieu et le référent peuvent être modifiés.';
  end if;

  update public.game_dates
  set title=btrim(new_title),
      starts_at=new_starts_at,
      ends_at=new_ends_at,
      location=nullif(btrim(coalesce(new_location,'')),''),
      referent=nullif(btrim(coalesce(new_referent,'')),'')
  where id=target_game_date_id;

  if new_starts_at<>v_old_starts_at then
    update public.gm_proposals
    set preferred_date=new_starts_at
    where preferred_date=v_old_starts_at
      and status in ('pending','approved');
  end if;

  return jsonb_build_object('updated',true);
end;
$$;
revoke all on function public.admin_update_game_date(uuid,text,timestamptz,timestamptz,text,text) from public, anon;
grant execute on function public.admin_update_game_date(uuid,text,timestamptz,timestamptz,text,text) to authenticated, service_role;

create or replace function public.admin_cancel_game_date(target_game_date_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $$
declare
  v_date_status session_status;
  v_ends_at timestamptz;
  v_table_count integer:=0;
  v_registration_count integer:=0;
  v_proposal_count integer:=0;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles
    where id=auth.uid() and role='admin' and coalesce(is_locked,false)=false
  ) then
    raise exception 'Accès réservé aux administrateurs actifs.';
  end if;

  select status,ends_at into v_date_status,v_ends_at
  from public.game_dates where id=target_game_date_id for update;
  if not found then raise exception 'Date introuvable.'; end if;
  if v_date_status='cancelled' then raise exception 'Cette date est déjà annulée.'; end if;
  if v_ends_at<=now() then
    raise exception 'Cette date est terminée : son historique ne peut plus être annulé.';
  end if;

  update public.game_dates set status='cancelled' where id=target_game_date_id;

  update public.gm_proposals
  set status='rejected',
      admin_comment='Proposition clôturée automatiquement : la date de jeu a été annulée.',
      reviewed_by=auth.uid(),
      reviewed_at=now()
  where preferred_date=(select starts_at from public.game_dates where id=target_game_date_id)
    and status in ('pending','approved');
  get diagnostics v_proposal_count=row_count;

  update public.game_tables set status='cancelled'
  where game_date_id=target_game_date_id and status<>'cancelled';
  get diagnostics v_table_count=row_count;

  -- registration_history_after_change logs each registration cancellation once.
  update public.registrations r
  set status='cancelled'
  where r.table_id in (select gt.id from public.game_tables gt where gt.game_date_id=target_game_date_id)
    and r.status in ('requested','accepted','waitlisted');
  get diagnostics v_registration_count=row_count;

  return jsonb_build_object(
    'tables_cancelled',v_table_count,
    'registrations_cancelled',v_registration_count,
    'proposals_closed',v_proposal_count
  );
end;
$$;
revoke all on function public.admin_cancel_game_date(uuid) from public, anon;
grant execute on function public.admin_cancel_game_date(uuid) to authenticated, service_role;

create or replace function public.admin_record_attendance(
  target_registration_id uuid,
  attendance_action text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  reg record;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Accès réservé aux administrateurs';
  end if;
  if attendance_action not in ('attended','no_show') then
    raise exception 'Action de présence invalide';
  end if;

  select r.id,r.table_id,r.player_id,r.status,d.starts_at into reg
  from public.registrations r
  join public.game_tables t on t.id=r.table_id
  join public.game_dates d on d.id=t.game_date_id
  where r.id=target_registration_id;
  if not found or reg.status <> 'accepted' then
    raise exception 'Seule une inscription acceptée peut être pointée';
  end if;
  if reg.starts_at>now() then
    raise exception 'Le pointage est disponible à partir du début de la séance.';
  end if;

  insert into public.assignment_history(registration_id,table_id,player_id,action,actor_id,occurred_at)
  values(reg.id,reg.table_id,reg.player_id,attendance_action,auth.uid(),clock_timestamp())
  on conflict (registration_id,action) where action in ('attended','no_show')
  do update set occurred_at=clock_timestamp(),actor_id=excluded.actor_id;
end;
$$;
revoke all on function public.admin_record_attendance(uuid,text) from public, anon;
grant execute on function public.admin_record_attendance(uuid,text) to authenticated;


-- ---------------------------------------------------------------------------
-- Durcissement sécurité (OWASP A01/A02) - profils, fonctions et privilèges
-- Les profils verrouillés ne conservent aucun rôle applicatif actif.
create or replace function public.current_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid())
    and coalesce(p.is_locked, false) = false
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'::public.app_role
      and coalesce(p.is_locked, false) = false
  )
$$;

create or replace function public.prevent_self_role_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_role text := coalesce(auth.jwt() ->> 'role', '');
  actor_is_active_admin boolean;
begin
  if actor_role = 'service_role' then
    return new;
  end if;

  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'::public.app_role
      and coalesce(p.is_locked, false) = false
  ) into actor_is_active_admin;

  if new.role is distinct from old.role and not actor_is_active_admin then
    raise exception 'Seul un administrateur actif peut modifier un rôle';
  end if;

  if new.email is distinct from old.email and not actor_is_active_admin then
    raise exception 'Seul un administrateur actif peut modifier l’adresse e-mail du profil';
  end if;

  if new.is_member is distinct from old.is_member and not actor_is_active_admin then
    raise exception 'Seul un administrateur actif peut modifier le statut d’adhésion';
  end if;

  if new.is_locked is distinct from old.is_locked then
    raise exception 'Le verrouillage des comptes doit passer par le service d’administration';
  end if;

  return new;
end;
$$;

revoke execute on function public.admin_cancel_game_date(uuid) from anon, public;
grant execute on function public.admin_cancel_game_date(uuid) to authenticated, service_role;
revoke execute on function public.admin_update_game_date(uuid, text, timestamptz, timestamptz, text, text) from anon, public;
grant execute on function public.admin_update_game_date(uuid, text, timestamptz, timestamptz, text, text) to authenticated, service_role;

-- Functions intentionally exposed only to authenticated users; no anon RPC access.
revoke all on function public.current_role() from public, anon;
grant execute on function public.current_role() to authenticated, service_role;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;
revoke all on function public.list_my_registrations_with_attendance() from public, anon;
grant execute on function public.list_my_registrations_with_attendance() to authenticated, service_role;

-- Les fonctions trigger ne sont pas des points d'entrée RPC.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.enforce_table_capacity() from public, anon, authenticated;
revoke execute on function public.log_registration_change() from public, anon, authenticated;
revoke execute on function public.prevent_gm_player_same_date() from public, anon, authenticated;
revoke execute on function public.prevent_self_role_change() from public, anon, authenticated;
revoke execute on function public.validate_table_gm() from public, anon, authenticated;
revoke execute on function public.validate_game_table_proposal_alignment() from public, anon, authenticated;
revoke execute on function public.validate_game_date_future() from public, anon, authenticated;
revoke execute on function public.validate_game_table_future_date() from public, anon, authenticated;
revoke execute on function public.prevent_registration_for_past_game_date() from public, anon, authenticated;
revoke execute on function public.prevent_duplicate_table_for_proposal() from public, anon, authenticated;
revoke execute on function public.validate_gm_proposal_date() from public, anon, authenticated;
