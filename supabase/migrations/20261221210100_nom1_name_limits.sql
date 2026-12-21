-- NOM-1 DB enforcement (idempotent). Test on STAGING first, then apply on PROD with explicit approval.
-- 1. teams: 0 out-of-bounds rows in prod -> standard validated CHECK constraints.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.teams'::regclass
      AND conname = 'teams_team_name_length_check'
  ) THEN
    ALTER TABLE public.teams
      ADD CONSTRAINT teams_team_name_length_check
      CHECK (char_length(btrim(team_name)) BETWEEN 3 AND 32);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.teams'::regclass
      AND conname = 'teams_game_name_length_check'
  ) THEN
    ALTER TABLE public.teams
      ADD CONSTRAINT teams_game_name_length_check
      CHECK (game_name IS NULL OR char_length(btrim(game_name)) BETWEEN 3 AND 60);
  END IF;
END;
$$;

-- 2. handle_new_user(): clamp OAuth display names (Google/Discord) to 3..20 chars
--    so sign-ups never fail the profiles.username length trigger below.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  meta jsonb;
  avatar text;
  uname text;
BEGIN
  meta := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  avatar := COALESCE(meta->>'avatar_url', meta->>'picture');

  uname := COALESCE(
    NULLIF(btrim(meta->>'full_name'), ''),
    NULLIF(btrim(meta->>'name'), '')
  );

  IF uname IS NOT NULL THEN
    uname := btrim(left(uname, 20));
  END IF;

  IF uname IS NULL OR char_length(uname) < 3 THEN
    uname := 'Jammer_' || upper(substr(NEW.id::text, 1, 6));
  END IF;

  INSERT INTO public.profiles (id, username, avatar_url)
  VALUES (NEW.id, uname, avatar)
  ON CONFLICT (id) DO UPDATE SET
    avatar_url = COALESCE(NULLIF(btrim(profiles.avatar_url), ''), EXCLUDED.avatar_url),
    username = COALESCE(NULLIF(btrim(profiles.username), ''), EXCLUDED.username);

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- 3. profiles.username: BEFORE INSERT OR UPDATE trigger (instead of CHECK NOT VALID).
--    Tolerates existing out-of-bounds usernames as long as they are not modified;
--    enforces 3..20 chars on INSERT or whenever an UPDATE changes the trimmed username.
CREATE OR REPLACE FUNCTION public.profiles_enforce_username_length()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_new text := btrim(COALESCE(NEW.username, ''));
  v_old text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    v_old := btrim(COALESCE(OLD.username, ''));
    IF v_new = v_old THEN
      RETURN NEW;
    END IF;
  END IF;

  IF pg_catalog.char_length(v_new) < 3 OR pg_catalog.char_length(v_new) > 20 THEN
    RAISE EXCEPTION 'Username must be between 3 and 20 characters.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.profiles_enforce_username_length() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS profiles_enforce_username_length_trg ON public.profiles;
CREATE TRIGGER profiles_enforce_username_length_trg
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_enforce_username_length();