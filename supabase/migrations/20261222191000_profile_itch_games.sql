-- ITCH-BACK-1 (S7): Profile shipped games from itch.io ("Games shipped" card).
-- Idempotent migration. DO NOT apply to staging/prod without explicit approval.

-- ============================================================================
-- 1. Table public.profile_itch_games
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profile_itch_games (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  itch_url text NOT NULL,
  itch_creator text NOT NULL,
  itch_slug text NOT NULL,
  itch_game_id bigint NULL,
  title text NOT NULL,
  summary text NULL,
  thumbnail_url text NULL,
  engine text NULL,
  role text NULL,
  jam_name text NULL,
  published_year integer NULL,
  source text NOT NULL DEFAULT 'url_import',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT profile_itch_games_user_creator_slug_key
    UNIQUE (user_id, itch_creator, itch_slug),

  CONSTRAINT profile_itch_games_itch_url_format_chk
    CHECK (
      char_length(itch_url) <= 300
      AND itch_url ~* '^https://[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.itch\.io/[a-z0-9][a-z0-9._-]{0,119}$'
    ),

  CONSTRAINT profile_itch_games_creator_format_chk
    CHECK (itch_creator ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'),

  CONSTRAINT profile_itch_games_slug_format_chk
    CHECK (itch_slug ~ '^[a-z0-9][a-z0-9._-]{0,119}$'),

  CONSTRAINT profile_itch_games_itch_game_id_pos_chk
    CHECK (itch_game_id IS NULL OR itch_game_id > 0),

  CONSTRAINT profile_itch_games_title_len_chk
    CHECK (char_length(btrim(title)) BETWEEN 1 AND 140),

  CONSTRAINT profile_itch_games_summary_len_chk
    CHECK (summary IS NULL OR char_length(summary) <= 320),

  CONSTRAINT profile_itch_games_thumbnail_url_chk
    CHECK (
      thumbnail_url IS NULL
      OR (
        char_length(thumbnail_url) <= 500
        AND thumbnail_url ~* '^https://(img\.itch\.zone|cdn\.itch\.io)/'
      )
    ),

  CONSTRAINT profile_itch_games_engine_len_chk
    CHECK (engine IS NULL OR char_length(engine) <= 60),

  CONSTRAINT profile_itch_games_role_len_chk
    CHECK (role IS NULL OR char_length(role) <= 80),

  CONSTRAINT profile_itch_games_jam_name_len_chk
    CHECK (jam_name IS NULL OR char_length(jam_name) <= 120),

  CONSTRAINT profile_itch_games_published_year_chk
    CHECK (published_year IS NULL OR (published_year >= 1990 AND published_year <= 2100)),

  CONSTRAINT profile_itch_games_source_chk
    CHECK (source IN ('url_import', 'manual', 'oauth_sync')),

  CONSTRAINT profile_itch_games_sort_order_chk
    CHECK (sort_order >= 0 AND sort_order <= 1000)
);

-- ============================================================================
-- 2. Indexes
-- ============================================================================
CREATE INDEX IF NOT EXISTS profile_itch_games_user_sort_idx
  ON public.profile_itch_games (user_id, sort_order ASC, created_at DESC);

-- ============================================================================
-- 3. updated_at trigger
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_profile_itch_games_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profile_itch_games_updated_at ON public.profile_itch_games;
CREATE TRIGGER trg_profile_itch_games_updated_at
  BEFORE UPDATE ON public.profile_itch_games
  FOR EACH ROW
  EXECUTE FUNCTION public.set_profile_itch_games_updated_at();

-- ============================================================================
-- 4. Row Level Security & Grants
-- ============================================================================
ALTER TABLE public.profile_itch_games ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profile_itch_games_select_public ON public.profile_itch_games;
DROP POLICY IF EXISTS profile_itch_games_insert_own ON public.profile_itch_games;
DROP POLICY IF EXISTS profile_itch_games_update_own ON public.profile_itch_games;
DROP POLICY IF EXISTS profile_itch_games_delete_own ON public.profile_itch_games;

-- Public profile showcase cards (non-sensitive portfolio links, no PII).
CREATE POLICY profile_itch_games_select_public
  ON public.profile_itch_games
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Mutations strictly scoped to the authenticated owner.
CREATE POLICY profile_itch_games_insert_own
  ON public.profile_itch_games
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND source IN ('url_import', 'manual')
  );

CREATE POLICY profile_itch_games_update_own
  ON public.profile_itch_games
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY profile_itch_games_delete_own
  ON public.profile_itch_games
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

GRANT SELECT ON public.profile_itch_games TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.profile_itch_games TO authenticated;

-- ============================================================================
-- 5. ITCH-SEC-FIX-1: DB-level hardening against direct PostgREST writes
-- ============================================================================

-- 5a. 12-game cap per user, serialized per user (no race between concurrent inserts).
CREATE OR REPLACE FUNCTION public.enforce_profile_itch_games_cap()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  existing_count integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(NEW.user_id::text));
  SELECT count(*) INTO existing_count
  FROM public.profile_itch_games
  WHERE user_id = NEW.user_id;
  IF existing_count >= 12 THEN
    RAISE EXCEPTION 'You can showcase up to 12 shipped games on your profile.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_profile_itch_games_cap() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_profile_itch_games_cap ON public.profile_itch_games;
CREATE TRIGGER trg_profile_itch_games_cap
  BEFORE INSERT ON public.profile_itch_games
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_profile_itch_games_cap();

-- 5b. Identity columns are immutable once a row exists (no source / itch_game_id / URL
-- spoofing through UPDATE, e.g. turning a manual row into 'oauth_import').
CREATE OR REPLACE FUNCTION public.protect_profile_itch_games_identity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.source IS DISTINCT FROM OLD.source
     OR NEW.itch_game_id IS DISTINCT FROM OLD.itch_game_id
     OR NEW.itch_url IS DISTINCT FROM OLD.itch_url
     OR NEW.itch_creator IS DISTINCT FROM OLD.itch_creator
     OR NEW.itch_slug IS DISTINCT FROM OLD.itch_slug THEN
    RAISE EXCEPTION 'Shipped game identity fields cannot be changed.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profile_itch_games_protect_identity ON public.profile_itch_games;
CREATE TRIGGER trg_profile_itch_games_protect_identity
  BEFORE UPDATE ON public.profile_itch_games
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_itch_games_identity();
