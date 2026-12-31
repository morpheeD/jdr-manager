-- Prevent a player from holding active registrations on two tables
-- for the same date, serialize concurrent attempts, and harden
-- SECURITY DEFINER function search_path settings.

create or replace function public.prevent_gm_player_same_date()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  target_game_date_id uuid;
begin
  if tg_table_name = 'registrations' then
    if new.status not in (
      'requested'::public.registration_status,
      'accepted'::public.registration_status,
      'waitlisted'::public.registration_status
    ) then
      return new;
    end if;

    select t.game_date_id
      into target_game_date_id
    from public.game_tables t
    where t.id = new.table_id;

    if target_game_date_id is null then
      raise exception 'Table introuvable pour cette inscription.';
    end if;

    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(new.player_id::text || ':' || target_game_date_id::text, 0::bigint)
    );

    if exists (
      select 1
      from public.registrations r
      join public.game_tables existing_table on existing_table.id = r.table_id
      where existing_table.game_date_id = target_game_date_id
        and existing_table.status in (
          'planning'::public.session_status,
          'open'::public.session_status,
          'full'::public.session_status
        )
        and r.player_id = new.player_id
        and r.status in (
          'requested'::public.registration_status,
          'accepted'::public.registration_status,
          'waitlisted'::public.registration_status
        )
        and existing_table.id <> new.table_id
        and (tg_op = 'INSERT' or r.id <> new.id)
    ) then
      raise exception 'Tu as déjà une inscription active ou en attente sur une autre table à cette date.';
    end if;

    if exists (
      select 1
      from public.game_tables t
      where t.game_date_id = target_game_date_id
        and t.gm_id = new.player_id
        and t.status in (
          'planning'::public.session_status,
          'open'::public.session_status,
          'full'::public.session_status
        )
    ) then
      raise exception 'Tu ne peux pas t’inscrire comme joueur à cette date : tu es déjà MJ d’une table.';
    end if;

  elsif tg_table_name = 'game_tables' then
    if new.status not in (
      'planning'::public.session_status,
      'open'::public.session_status,
      'full'::public.session_status
    ) then
      return new;
    end if;

    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(new.gm_id::text || ':' || new.game_date_id::text, 0::bigint)
    );

    if exists (
      select 1
      from public.registrations r
      join public.game_tables existing_table on existing_table.id = r.table_id
      where existing_table.game_date_id = new.game_date_id
        and existing_table.status in (
          'planning'::public.session_status,
          'open'::public.session_status,
          'full'::public.session_status
        )
        and r.player_id = new.gm_id
        and r.status in (
          'requested'::public.registration_status,
          'accepted'::public.registration_status,
          'waitlisted'::public.registration_status
        )
    ) then
      raise exception 'Ce MJ possède déjà une inscription comme joueur à cette date.';
    end if;
  end if;

  return new;
end;
$function$;

create or replace function public.admin_cancel_game_date(target_game_date_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_date_status public.session_status;
  v_ends_at timestamptz;
  v_table_count integer := 0;
  v_registration_count integer := 0;
  v_proposal_count integer := 0;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'::public.app_role
      and coalesce(is_locked, false) = false
  ) then
    raise exception 'Accès réservé aux administrateurs actifs.';
  end if;

  select status, ends_at
    into v_date_status, v_ends_at
  from public.game_dates
  where id = target_game_date_id
  for update;

  if not found then
    raise exception 'Date introuvable.';
  end if;
  if v_date_status = 'cancelled'::public.session_status then
    raise exception 'Cette date est déjà annulée.';
  end if;
  if v_ends_at <= pg_catalog.now() then
    raise exception 'Cette date est terminée : son historique ne peut plus être annulé.';
  end if;

  update public.game_dates
  set status = 'cancelled'::public.session_status
  where id = target_game_date_id;

  update public.gm_proposals
  set status = 'rejected'::public.proposal_status,
      admin_comment = 'Proposition clôturée automatiquement : la date de jeu a été annulée.',
      reviewed_by = auth.uid(),
      reviewed_at = pg_catalog.now()
  where preferred_date = (
    select starts_at from public.game_dates where id = target_game_date_id
  )
    and status in (
      'pending'::public.proposal_status,
      'approved'::public.proposal_status
    );
  get diagnostics v_proposal_count = row_count;

  update public.game_tables
  set status = 'cancelled'::public.session_status
  where game_date_id = target_game_date_id
    and status <> 'cancelled'::public.session_status;
  get diagnostics v_table_count = row_count;

  update public.registrations r
  set status = 'cancelled'::public.registration_status
  where r.table_id in (
    select gt.id
    from public.game_tables gt
    where gt.game_date_id = target_game_date_id
  )
    and r.status in (
      'requested'::public.registration_status,
      'accepted'::public.registration_status,
      'waitlisted'::public.registration_status
    );
  get diagnostics v_registration_count = row_count;

  return pg_catalog.jsonb_build_object(
    'tables_cancelled', v_table_count,
    'registrations_cancelled', v_registration_count,
    'proposals_closed', v_proposal_count
  );
end;
$function$;

alter function public.handle_new_user() set search_path = '';
alter function public.log_registration_change() set search_path = '';
alter function public.enforce_table_capacity() set search_path = '';
alter function public.admin_update_game_date(uuid, text, timestamptz, timestamptz, text, text) set search_path = '';
alter function public.admin_rotation_suggestions(uuid) set search_path = '';
alter function public.list_my_registrations() set search_path = '';
alter function public.list_my_registrations_with_attendance() set search_path = '';
alter function public.list_open_tables() set search_path = '';
alter function public.list_private_roster() set search_path = '';

revoke all on function public.prevent_gm_player_same_date() from public, anon, authenticated;
