-- Manual, reversible functional smoke test for the registration/date rules.
-- Run as a database owner in SQL Editor after applying the corresponding migration.
-- Requires one unlocked player, one unlocked GM, and one unlocked admin profile.
-- All temporary records are removed before this DO block finishes.

DO $registration_smoke$
DECLARE
  v_player uuid;
  v_gm uuid;
  v_admin uuid;
  v_date uuid;
  v_starts_at timestamptz := pg_catalog.now() + interval '30 days';
  v_prop1 uuid;
  v_prop2 uuid;
  v_table1 uuid;
  v_table2 uuid;
  v_reg1 uuid;
  v_reg2 uuid;
  v_result jsonb;
  v_count integer;
BEGIN
  SELECT id INTO v_player FROM public.profiles
  WHERE role='player'::public.app_role AND NOT coalesce(is_locked,false)
  ORDER BY created_at LIMIT 1;
  SELECT id INTO v_gm FROM public.profiles
  WHERE role='gm'::public.app_role AND NOT coalesce(is_locked,false)
  ORDER BY created_at LIMIT 1;
  SELECT id INTO v_admin FROM public.profiles
  WHERE role='admin'::public.app_role AND NOT coalesce(is_locked,false)
  ORDER BY created_at LIMIT 1;

  IF v_player IS NULL OR v_gm IS NULL OR v_admin IS NULL THEN
    RAISE EXCEPTION 'Smoke test requires an unlocked player, GM and administrator profile.';
  END IF;

  INSERT INTO public.game_dates(title,starts_at,ends_at,status)
  VALUES ('AUDIT TEST - temporary',v_starts_at,v_starts_at + interval '4 hours','open')
  RETURNING id INTO v_date;

  PERFORM pg_catalog.set_config('request.jwt.claim.sub',v_admin::text,true);
  v_result := public.admin_update_game_date(
    v_date,'AUDIT TEST - updated',v_starts_at,v_starts_at + interval '4 hours',
    'Test location','Test referent'
  );
  IF coalesce((v_result->>'updated')::boolean,false) IS NOT TRUE THEN
    RAISE EXCEPTION 'admin_update_game_date smoke test failed.';
  END IF;

  INSERT INTO public.gm_proposals(gm_id,preferred_date,scenario_title,system_name,max_players,level,format,status)
  VALUES (v_gm,v_starts_at,'AUDIT TEST - table one','Test',5,'beginner','one_shot','pending')
  RETURNING id INTO v_prop1;
  INSERT INTO public.gm_proposals(gm_id,preferred_date,scenario_title,system_name,max_players,level,format,status)
  VALUES (v_gm,v_starts_at,'AUDIT TEST - table two','Test',5,'beginner','one_shot','pending')
  RETURNING id INTO v_prop2;
  UPDATE public.gm_proposals SET status='approved' WHERE id IN (v_prop1,v_prop2);

  INSERT INTO public.game_tables(game_date_id,proposal_id,gm_id,scenario_title,system_name,capacity,level,format,status)
  VALUES (v_date,v_prop1,v_gm,'AUDIT TEST - table one','Test',5,'beginner','one_shot','open')
  RETURNING id INTO v_table1;
  INSERT INTO public.game_tables(game_date_id,proposal_id,gm_id,scenario_title,system_name,capacity,level,format,status)
  VALUES (v_date,v_prop2,v_gm,'AUDIT TEST - table two','Test',5,'beginner','one_shot','open')
  RETURNING id INTO v_table2;

  INSERT INTO public.registrations(table_id,player_id,status)
  VALUES (v_table1,v_player,'requested')
  RETURNING id INTO v_reg1;

  BEGIN
    INSERT INTO public.registrations(table_id,player_id,status)
    VALUES (v_table2,v_player,'requested');
    RAISE EXCEPTION 'TEST_FAILED_DUPLICATE_BOOKING_WAS_ACCEPTED';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'TEST_FAILED_DUPLICATE_BOOKING_WAS_ACCEPTED' THEN RAISE; END IF;
    IF SQLERRM <> 'Tu as déjà une inscription active ou en attente sur une autre table à cette date.' THEN RAISE; END IF;
  END;

  UPDATE public.registrations SET status='cancelled' WHERE id=v_reg1;
  INSERT INTO public.registrations(table_id,player_id,status)
  VALUES (v_table2,v_player,'requested')
  RETURNING id INTO v_reg2;

  UPDATE public.registrations SET status='waitlisted' WHERE id=v_reg2;
  BEGIN
    UPDATE public.registrations SET status='requested' WHERE id=v_reg1;
    RAISE EXCEPTION 'TEST_FAILED_WAITLISTED_DUPLICATE_WAS_ACCEPTED';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'TEST_FAILED_WAITLISTED_DUPLICATE_WAS_ACCEPTED' THEN RAISE; END IF;
    IF SQLERRM <> 'Tu as déjà une inscription active ou en attente sur une autre table à cette date.' THEN RAISE; END IF;
  END;

  BEGIN
    INSERT INTO public.registrations(table_id,player_id,status)
    VALUES (v_table1,v_gm,'requested');
    RAISE EXCEPTION 'TEST_FAILED_GM_PLAYER_EXCLUSION_WAS_BYPASSED';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'TEST_FAILED_GM_PLAYER_EXCLUSION_WAS_BYPASSED' THEN RAISE; END IF;
    IF SQLERRM <> 'Tu ne peux pas t’inscrire comme joueur à cette date : tu es déjà MJ d’une table.' THEN RAISE; END IF;
  END;

  -- Verify RPCs after search_path hardening.
  PERFORM pg_catalog.set_config('request.jwt.claim.sub',v_player::text,true);
  IF NOT EXISTS (
    SELECT 1 FROM public.list_my_registrations_with_attendance() WHERE id=v_reg2
  ) THEN
    RAISE EXCEPTION 'list_my_registrations_with_attendance smoke test failed.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.list_open_tables() WHERE table_id=v_table1
  ) THEN
    RAISE EXCEPTION 'list_open_tables smoke test failed.';
  END IF;

  PERFORM pg_catalog.set_config('request.jwt.claim.sub',v_admin::text,true);
  IF NOT EXISTS (
    SELECT 1 FROM public.admin_rotation_suggestions(v_table2) WHERE player_id=v_player
  ) THEN
    RAISE EXCEPTION 'admin_rotation_suggestions smoke test failed.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.list_private_roster() WHERE table_id=v_table1 AND registration_id=v_reg1
  ) THEN
    RAISE EXCEPTION 'list_private_roster smoke test failed.';
  END IF;

  v_result := public.admin_cancel_game_date(v_date);
  IF (v_result->>'tables_cancelled')::integer <> 2
     OR (v_result->>'registrations_cancelled')::integer <> 1
     OR (v_result->>'proposals_closed')::integer <> 2 THEN
    RAISE EXCEPTION 'admin_cancel_game_date smoke test returned unexpected counts: %',v_result;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.game_dates WHERE id=v_date AND status='cancelled'::public.session_status
  ) THEN
    RAISE EXCEPTION 'Date cancellation did not persist.';
  END IF;

  DELETE FROM public.assignment_history WHERE table_id IN (v_table1,v_table2);
  DELETE FROM public.registrations WHERE table_id IN (v_table1,v_table2);
  DELETE FROM public.game_tables WHERE id IN (v_table1,v_table2);
  DELETE FROM public.gm_proposals WHERE id IN (v_prop1,v_prop2);
  DELETE FROM public.game_dates WHERE id=v_date;
END;
$registration_smoke$;
