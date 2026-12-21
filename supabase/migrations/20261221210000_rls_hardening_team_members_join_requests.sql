-- DB-PREP-2 / CRIT-3: Hardening RLS on public.team_members and public.join_requests.
-- Idempotent. Test on STAGING first, then apply on PROD with explicit approval.

-- ============================================================================
-- 1. public.team_members
-- ============================================================================
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;

-- Drop the permissive flaw and legacy duplicate policies
DROP POLICY IF EXISTS team_members_insert_owner_or_invitee ON public.team_members;
DROP POLICY IF EXISTS team_members_leader_insert ON public.team_members;
DROP POLICY IF EXISTS team_members_join_via_invitation ON public.team_members;
DROP POLICY IF EXISTS "Team leaders or self can delete from team_members" ON public.team_members;
DROP POLICY IF EXISTS team_members_delete ON public.team_members;
DROP POLICY IF EXISTS "Team members are viewable by authenticated users" ON public.team_members;
DROP POLICY IF EXISTS team_members_select_authenticated ON public.team_members;

-- SELECT: authenticated users (unchanged app behavior; roles/IDs only, no PII)
CREATE POLICY team_members_select_authenticated ON public.team_members
  FOR SELECT TO authenticated
  USING (true);

-- INSERT (1): squad owner adds a member (e.g. acceptJoinApplication)
CREATE POLICY team_members_leader_insert ON public.team_members
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.teams t
      WHERE t.id = team_members.team_id
        AND t.user_id = auth.uid()
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.team_members existing
      WHERE existing.team_id = team_members.team_id
        AND existing.user_id = team_members.user_id
    )
  );

-- INSERT (2): invitee joins via an existing pending invitation (acceptTeamInvitation)
CREATE POLICY team_members_join_via_invitation ON public.team_members
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND NOT EXISTS (
      SELECT 1 FROM public.team_members existing
      WHERE existing.team_id = team_members.team_id
        AND existing.user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1 FROM public.join_requests jr
      WHERE jr.team_id = team_members.team_id
        AND jr.sender_id = auth.uid()
        AND jr.type = 'invitation'
        AND jr.status = 'pending'
    )
  );

-- DELETE: member leaves or squad owner kicks a member
CREATE POLICY team_members_delete ON public.team_members
  FOR DELETE TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.teams t
      WHERE t.id = team_members.team_id
        AND t.user_id = auth.uid()
    )
  );

-- Tighten table privileges (no anon access, no client UPDATE)
REVOKE ALL ON TABLE public.team_members FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.team_members TO authenticated;
GRANT ALL ON TABLE public.team_members TO service_role;

-- ============================================================================
-- 2. public.join_requests
-- ============================================================================
ALTER TABLE public.join_requests ENABLE ROW LEVEL SECURITY;

-- Drop the permissive flaw and rebuild clean, non-overlapping policies
DROP POLICY IF EXISTS join_requests_update_team_owner_or_sender ON public.join_requests;
DROP POLICY IF EXISTS join_requests_update_team_leader ON public.join_requests;
DROP POLICY IF EXISTS join_requests_update_invitee ON public.join_requests;
DROP POLICY IF EXISTS join_requests_insert ON public.join_requests;
DROP POLICY IF EXISTS join_requests_delete ON public.join_requests;
DROP POLICY IF EXISTS join_requests_select ON public.join_requests;
DROP POLICY IF EXISTS join_requests_select_sender_or_team_owner ON public.join_requests;
DROP POLICY IF EXISTS join_requests_select_team_members ON public.join_requests;

-- SELECT: sender/invitee, squad owner, or squad members for accepted applications
CREATE POLICY join_requests_select_sender_or_team_owner ON public.join_requests
  FOR SELECT TO authenticated
  USING (
    auth.uid() = sender_id
    OR EXISTS (
      SELECT 1 FROM public.teams t
      WHERE t.id = join_requests.team_id
        AND t.user_id = auth.uid()
    )
  );

CREATE POLICY join_requests_select_team_members ON public.join_requests
  FOR SELECT TO authenticated
  USING (
    status = 'accepted'
    AND type = 'application'
    AND EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.team_id = join_requests.team_id
        AND tm.user_id = auth.uid()
    )
  );

-- INSERT: always starts as 'pending'
CREATE POLICY join_requests_insert ON public.join_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    status = 'pending'
    AND (
      (type = 'application' AND auth.uid() = sender_id)
      OR (
        type = 'invitation'
        AND EXISTS (
          SELECT 1 FROM public.teams t
          WHERE t.id = join_requests.team_id
            AND t.user_id = auth.uid()
        )
      )
    )
  );

-- UPDATE (1): squad owner updates requests of their squad (accept/reject applications, reject invitations)
CREATE POLICY join_requests_update_team_leader ON public.join_requests
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.teams t
      WHERE t.id = join_requests.team_id
        AND t.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.teams t
      WHERE t.id = join_requests.team_id
        AND t.user_id = auth.uid()
    )
  );

-- UPDATE (2): invitee accepts or rejects their own PENDING invitation only
CREATE POLICY join_requests_update_invitee ON public.join_requests
  FOR UPDATE TO authenticated
  USING (
    type = 'invitation'
    AND sender_id = auth.uid()
    AND status = 'pending'
  )
  WITH CHECK (
    type = 'invitation'
    AND sender_id = auth.uid()
    AND status IN ('accepted', 'rejected')
  );

-- DELETE: sender/invitee (cancel own application or cleanup on leave) or squad owner (cancel invitation)
CREATE POLICY join_requests_delete ON public.join_requests
  FOR DELETE TO authenticated
  USING (
    auth.uid() = sender_id
    OR EXISTS (
      SELECT 1 FROM public.teams t
      WHERE t.id = join_requests.team_id
        AND t.user_id = auth.uid()
    )
  );

-- Prevent changing team_id, sender_id, or type on UPDATE (blocks team_id swap & type flip attacks)
CREATE OR REPLACE FUNCTION public.join_requests_immutable_identity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.team_id IS DISTINCT FROM OLD.team_id
     OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
     OR NEW.type IS DISTINCT FROM OLD.type THEN
    RAISE EXCEPTION 'team_id, sender_id, and type are immutable on join_requests'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.join_requests_immutable_identity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS join_requests_immutable_identity_trg ON public.join_requests;
CREATE TRIGGER join_requests_immutable_identity_trg
  BEFORE UPDATE ON public.join_requests
  FOR EACH ROW EXECUTE FUNCTION public.join_requests_immutable_identity();

-- Tighten table privileges (no anon access)
REVOKE ALL ON TABLE public.join_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.join_requests TO authenticated;
GRANT ALL ON TABLE public.join_requests TO service_role;