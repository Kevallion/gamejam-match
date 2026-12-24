-- QA P2-2..P2-5 hardening for S7/S9/S10 tables and helpers.
-- Idempotent migration: safe to re-run.

-- ============================================================================
-- P2-2: Enforce team_tasks.assignee_id belongs to team owner or team_members
-- ============================================================================
CREATE OR REPLACE FUNCTION public.enforce_team_task_assignee()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.assignee_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.teams t
    WHERE t.id = NEW.team_id
      AND t.user_id = NEW.assignee_id
  ) AND NOT EXISTS (
    SELECT 1
    FROM public.team_members tm
    WHERE tm.team_id = NEW.team_id
      AND tm.user_id = NEW.assignee_id
  ) THEN
    RAISE EXCEPTION 'Assignee must belong to this squad.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_team_task_assignee() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_team_tasks_check_assignee ON public.team_tasks;
CREATE TRIGGER trg_team_tasks_check_assignee
  BEFORE INSERT OR UPDATE OF team_id, assignee_id ON public.team_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_team_task_assignee();

-- ============================================================================
-- P2-3: Prevent authenticated users from modifying reminded_*_at on jam_bookmarks
-- ============================================================================
CREATE OR REPLACE FUNCTION public.protect_jam_bookmark_reminder_timestamps()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  jwt_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
BEGIN
  IF current_user = 'authenticated' OR jwt_role = 'authenticated' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.reminded_7d_at := NULL;
      NEW.reminded_1d_at := NULL;
    ELSIF TG_OP = 'UPDATE' THEN
      NEW.reminded_7d_at := OLD.reminded_7d_at;
      NEW.reminded_1d_at := OLD.reminded_1d_at;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_jam_bookmark_reminder_timestamps() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_jam_bookmarks_protect_reminded_at ON public.jam_bookmarks;
CREATE TRIGGER trg_jam_bookmarks_protect_reminded_at
  BEFORE INSERT OR UPDATE ON public.jam_bookmarks
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_jam_bookmark_reminder_timestamps();

-- ============================================================================
-- P2-4: Row caps / quotas with transaction-scoped advisory locks
-- ============================================================================
CREATE OR REPLACE FUNCTION public.enforce_team_tasks_quota()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_count integer;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('team_tasks:' || NEW.team_id::text));
  SELECT count(*)::integer INTO current_count
  FROM public.team_tasks
  WHERE team_id = NEW.team_id;

  IF current_count >= 200 THEN
    RAISE EXCEPTION 'Task limit reached for this squad (max 200).'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_team_tasks_quota() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_team_tasks_quota ON public.team_tasks;
CREATE TRIGGER trg_team_tasks_quota
  BEFORE INSERT ON public.team_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_team_tasks_quota();

CREATE OR REPLACE FUNCTION public.enforce_team_notes_quota()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_count integer;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('team_notes:' || NEW.team_id::text));
  SELECT count(*)::integer INTO current_count
  FROM public.team_notes
  WHERE team_id = NEW.team_id;

  IF current_count >= 50 THEN
    RAISE EXCEPTION 'Note limit reached for this squad (max 50).'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_team_notes_quota() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_team_notes_quota ON public.team_notes;
CREATE TRIGGER trg_team_notes_quota
  BEFORE INSERT ON public.team_notes
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_team_notes_quota();

CREATE OR REPLACE FUNCTION public.enforce_team_links_quota()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_count integer;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('team_links:' || NEW.team_id::text));
  SELECT count(*)::integer INTO current_count
  FROM public.team_links
  WHERE team_id = NEW.team_id;

  IF current_count >= 50 THEN
    RAISE EXCEPTION 'Link limit reached for this squad (max 50).'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_team_links_quota() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_team_links_quota ON public.team_links;
CREATE TRIGGER trg_team_links_quota
  BEFORE INSERT ON public.team_links
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_team_links_quota();

CREATE OR REPLACE FUNCTION public.enforce_jam_bookmarks_quota()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_count integer;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('jam_bookmarks:' || NEW.user_id::text));
  SELECT count(*)::integer INTO current_count
  FROM public.jam_bookmarks
  WHERE user_id = NEW.user_id;

  IF current_count >= 200 THEN
    RAISE EXCEPTION 'Saved jam limit reached (max 200).'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_jam_bookmarks_quota() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_jam_bookmarks_quota ON public.jam_bookmarks;
CREATE TRIGGER trg_jam_bookmarks_quota
  BEFORE INSERT ON public.jam_bookmarks
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_jam_bookmarks_quota();

-- ============================================================================
-- P2-5: Function search_path + minimal table grants
-- ============================================================================
ALTER FUNCTION public.is_team_owner_or_member(uuid)
  SET search_path = public, pg_temp;

REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE
  public.team_tasks,
  public.team_notes,
  public.team_links,
  public.jam_bookmarks
FROM authenticated, anon, public;

REVOKE UPDATE ON TABLE public.team_links
FROM authenticated, anon, public;
