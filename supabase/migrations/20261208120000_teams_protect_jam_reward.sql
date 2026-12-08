-- D1: stop owners from forging the "jam completed" XP reward through the client.
--
-- Flaw: RLS policy teams_update_own lets an owner UPDATE any column of their team
-- from the browser (anon key + own JWT). They could reset
-- teams.jam_completion_xp_claimed to false, or set a past teams.jam_end_date, and
-- call claimTeamJamCompletedXp again for +150 XP each time.
--
-- Approach: BEFORE INSERT OR UPDATE trigger instead of column-level privileges.
-- `anon` and `authenticated` hold a TABLE-level UPDATE grant on public.teams, which
-- overrides any column REVOKE; a column lockdown would require revoking table
-- UPDATE and re-granting every other column by name (and every future column).
-- The trigger is column-agnostic, holds even if grants are ever re-widened, and is
-- the only place where the conditional jam_end_date rules can be expressed.
--
-- The function is SECURITY INVOKER on purpose: current_user is then the real
-- caller role (PostgREST does SET ROLE anon/authenticated/service_role). The
-- server (service_role, via createAdminClient) and postgres/supabase_admin are
-- exempt; every other role is treated as a client and restricted (fail closed).
--
-- Rules for client roles:
--   INSERT: jam_completion_xp_claimed must be false; jam_end_date must not be on a
--           UTC calendar day before today (jam dates are stored at 12:00 UTC of the
--           picked day, so "today" must stay valid even after noon).
--   UPDATE: jam_completion_xp_claimed can never change; a change of the jam_end_date
--           UTC calendar day is refused once the reward is claimed, and refused when
--           the new day is before today. Same-day edits (e.g. legacy 23:59:59.999 ->
--           12:00 UTC) and every other column stay editable.
--
-- Idempotent (CREATE OR REPLACE + DROP TRIGGER IF EXISTS). Staging first; production
-- only on explicit approval.

CREATE OR REPLACE FUNCTION public.teams_protect_jam_reward()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  today_utc date := (pg_catalog.timezone('UTC', pg_catalog.now()))::date;
  new_end_day date;
  old_end_day date;
BEGIN
  -- Trusted callers: server (service_role), SQL editor / migrations.
  IF current_user IN ('service_role', 'postgres', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  new_end_day := (pg_catalog.timezone('UTC', NEW.jam_end_date))::date;

  IF TG_OP = 'INSERT' THEN
    IF NEW.jam_completion_xp_claimed IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'jam_completion_xp_claimed is managed by the server'
        USING ERRCODE = '42501';
    END IF;
    IF new_end_day IS NOT NULL AND new_end_day < today_utc THEN
      RAISE EXCEPTION 'jam_end_date cannot be in the past'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE
  IF NEW.jam_completion_xp_claimed IS DISTINCT FROM OLD.jam_completion_xp_claimed THEN
    RAISE EXCEPTION 'jam_completion_xp_claimed is managed by the server'
      USING ERRCODE = '42501';
  END IF;

  old_end_day := (pg_catalog.timezone('UTC', OLD.jam_end_date))::date;
  IF new_end_day IS DISTINCT FROM old_end_day THEN
    IF OLD.jam_completion_xp_claimed THEN
      RAISE EXCEPTION 'jam_end_date cannot change after the jam completion reward was claimed'
        USING ERRCODE = '42501';
    END IF;
    IF new_end_day IS NOT NULL AND new_end_day < today_utc THEN
      RAISE EXCEPTION 'jam_end_date cannot be moved to a past day'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.teams_protect_jam_reward() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS teams_protect_jam_reward_trg ON public.teams;
CREATE TRIGGER teams_protect_jam_reward_trg
  BEFORE INSERT OR UPDATE ON public.teams
  FOR EACH ROW
  EXECUTE FUNCTION public.teams_protect_jam_reward();
