-- Deferred backlog: atomic kick, accept capacity lock, collision-safe jam identity.
-- Idempotent. Do not apply on production without explicit owner approval.
-- Preview deployments keep working before this migration: the app falls back
-- when the new RPCs or the slug column are absent.

-- ============================================================================
-- 1. Collision-safe external_jams identity
-- ============================================================================
-- Keep every stored itch_id and UUID. Widen itch_id so a 52-bit slug digest
-- can be stored when the legacy 32-bit hash is already taken. Add slug as the
-- unique natural key for itch.io jam URLs.

ALTER TABLE public.external_jams
  ALTER COLUMN itch_id TYPE bigint USING itch_id::bigint;

ALTER TABLE public.external_jams
  ADD COLUMN IF NOT EXISTS slug text;

UPDATE public.external_jams
SET slug = lower(replace(substring(url FROM '(?i)/jam/([a-z0-9][a-z0-9_-]*)'), '_', '-'))
WHERE slug IS NULL
  AND url IS NOT NULL
  AND url ~* '/jam/[a-z0-9]';

CREATE UNIQUE INDEX IF NOT EXISTS external_jams_slug_unique
  ON public.external_jams (slug)
  WHERE slug IS NOT NULL;

COMMENT ON COLUMN public.external_jams.slug IS
  'Canonical itch.io jam slug. Unique when present. Existing itch_id values are preserved.';

-- ============================================================================
-- 2. Atomic kick
-- ============================================================================
-- One transaction: owner check, delete membership, mark that jammer
-- applications rejected. Notifications stay in the server action after commit.

CREATE OR REPLACE FUNCTION public.kick_team_member(p_team_id uuid, p_member_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_deleted integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'You must be signed in.');
  END IF;

  IF p_team_id IS NULL OR p_member_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid request.');
  END IF;

  SELECT t.user_id
    INTO v_owner
  FROM public.teams t
  WHERE t.id = p_team_id
  FOR UPDATE;

  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Squad not found.');
  END IF;

  IF v_owner IS DISTINCT FROM v_uid THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Only the squad owner can remove a member.');
  END IF;

  IF p_member_user_id = v_owner THEN
    RETURN jsonb_build_object('ok', false, 'error', 'The squad owner cannot be removed.');
  END IF;

  DELETE FROM public.team_members
  WHERE team_id = p_team_id
    AND user_id = p_member_user_id;

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  IF v_deleted = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This jammer is not a member of this squad.');
  END IF;

  UPDATE public.join_requests
  SET status = 'rejected'
  WHERE team_id = p_team_id
    AND sender_id = p_member_user_id
    AND type = 'application';

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.kick_team_member(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.kick_team_member(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.kick_team_member(uuid, uuid) TO authenticated;

COMMENT ON FUNCTION public.kick_team_member(uuid, uuid) IS
  'Squad owner removes a member and marks that jammer applications rejected in one transaction.';

-- ============================================================================
-- 3. Accept application with a team row lock
-- ============================================================================
-- Concurrent accepts for the same squad serialize on the teams row, then
-- recount filled seats before insert. Membership and request status commit
-- together.

CREATE OR REPLACE FUNCTION public.accept_join_application(p_join_request_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_req public.join_requests%ROWTYPE;
  v_owner uuid;
  v_looking jsonb;
  v_role text;
  v_slots integer := 0;
  v_used integer := 0;
  v_updated integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'You must be signed in.');
  END IF;

  IF p_join_request_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid request.');
  END IF;

  SELECT *
    INTO v_req
  FROM public.join_requests
  WHERE id = p_join_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Could not read the request.');
  END IF;

  SELECT t.user_id, t.looking_for
    INTO v_owner, v_looking
  FROM public.teams t
  WHERE t.id = v_req.team_id
  FOR UPDATE;

  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Squad not found.');
  END IF;

  IF v_owner IS DISTINCT FROM v_uid THEN
    RETURN jsonb_build_object('ok', false, 'error', 'You are not allowed to accept this application.');
  END IF;

  IF v_req.type IS DISTINCT FROM 'application' OR v_req.status IS DISTINCT FROM 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This request cannot be accepted.');
  END IF;

  IF v_req.sender_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid applicant.');
  END IF;

  v_role := v_req.target_role;

  SELECT COUNT(*)::integer
    INTO v_slots
  FROM jsonb_array_elements(
    CASE
      WHEN jsonb_typeof(COALESCE(v_looking, '[]'::jsonb)) = 'array' THEN COALESCE(v_looking, '[]'::jsonb)
      ELSE '[]'::jsonb
    END
  ) AS slot
  WHERE lower(COALESCE(slot->>'role', '')) = lower(COALESCE(v_role, ''));

  IF v_slots = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Role no longer available.');
  END IF;

  SELECT COUNT(*)::integer
    INTO v_used
  FROM public.team_members tm
  WHERE tm.team_id = v_req.team_id
    AND tm.role IS NOT DISTINCT FROM v_role;

  IF v_used >= v_slots THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Role already filled.');
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.team_members tm
    WHERE tm.team_id = v_req.team_id
      AND tm.user_id = v_req.sender_id
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This jammer is already a member of this squad.');
  END IF;

  BEGIN
    INSERT INTO public.team_members (team_id, user_id, role)
    VALUES (v_req.team_id, v_req.sender_id, COALESCE(v_role, 'member'));
  EXCEPTION
    WHEN unique_violation THEN
      RETURN jsonb_build_object('ok', false, 'error', 'This jammer is already a member of this squad.');
  END;

  UPDATE public.join_requests
  SET status = 'accepted'
  WHERE id = p_join_request_id
    AND status = 'pending';

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated = 0 THEN
    RAISE EXCEPTION 'This request was already handled.' USING ERRCODE = 'P0001';
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'team_id', v_req.team_id,
    'sender_id', v_req.sender_id,
    'target_role', v_role
  );
END;
$$;

REVOKE ALL ON FUNCTION public.accept_join_application(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.accept_join_application(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.accept_join_application(uuid) TO authenticated;

COMMENT ON FUNCTION public.accept_join_application(uuid) IS
  'Squad owner accepts a pending application under a team row lock so concurrent accepts cannot exceed role capacity.';
