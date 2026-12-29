-- Fix Google/OAuth sign-up 500 (SQLSTATE 23505 on profiles_username_key)
-- when an incoming display name or Jammer_XXXXXX fallback is already taken.
-- Keeps the original trimmed/truncated name (3..20 chars) when free; appends a
-- short random suffix (clamped to 3..20 chars) on profiles_username_key collisions.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  meta jsonb;
  avatar text;
  base_name text;
  candidate text;
  v_suffix text;
  v_prefix text;
  v_constraint text;
  v_attempt integer := 0;
BEGIN
  meta := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  avatar := COALESCE(meta->>'avatar_url', meta->>'picture');

  base_name := COALESCE(
    NULLIF(btrim(meta->>'full_name'), ''),
    NULLIF(btrim(meta->>'name'), '')
  );

  IF base_name IS NOT NULL THEN
    base_name := btrim(left(base_name, 20));
  END IF;

  IF base_name IS NULL OR char_length(base_name) < 3 THEN
    base_name := 'Jammer_' || upper(substr(NEW.id::text, 1, 6));
  END IF;

  candidate := base_name;

  LOOP
    BEGIN
      INSERT INTO public.profiles (id, username, avatar_url)
      VALUES (NEW.id, candidate, avatar)
      ON CONFLICT (id) DO UPDATE SET
        avatar_url = COALESCE(NULLIF(btrim(profiles.avatar_url), ''), EXCLUDED.avatar_url),
        username = COALESCE(NULLIF(btrim(profiles.username), ''), EXCLUDED.username);

      EXIT;
    EXCEPTION
      WHEN unique_violation THEN
        GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
        IF v_constraint IS DISTINCT FROM 'profiles_username_key' THEN
          RAISE;
        END IF;

        v_attempt := v_attempt + 1;
        IF v_attempt > 20 THEN
          RAISE;
        END IF;

        IF v_attempt <= 12 THEN
          v_suffix := '_' || upper(
            substr(
              pg_catalog.md5(
                pg_catalog.random()::text
                || pg_catalog.clock_timestamp()::text
                || NEW.id::text
                || v_attempt::text
              ),
              1,
              5
            )
          );
          v_prefix := rtrim(left(base_name, 20 - char_length(v_suffix)));
          IF v_prefix IS NULL OR char_length(btrim(v_prefix)) = 0 THEN
            v_prefix := 'Jammer';
          END IF;
          candidate := btrim(v_prefix || v_suffix);
        ELSE
          candidate := 'Jammer_' || upper(
            substr(
              pg_catalog.md5(
                pg_catalog.random()::text
                || pg_catalog.clock_timestamp()::text
                || NEW.id::text
                || v_attempt::text
              ),
              1,
              13
            )
          );
        END IF;
    END;
  END LOOP;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO postgres, service_role;
