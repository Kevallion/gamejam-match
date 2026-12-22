-- ITCH-OAUTH-1 (S7): itch.io OAuth 2.0 connections & server-only encrypted tokens.
-- Idempotent migration. DO NOT apply to staging/prod without explicit approval.

-- ============================================================================
-- 1. public.user_itch_connections (non-sensitive link metadata, NO tokens)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_itch_connections (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  itch_user_id bigint NOT NULL,
  itch_username text NOT NULL,
  itch_display_name text NULL,
  itch_profile_url text NULL,
  itch_cover_url text NULL,
  scopes text[] NOT NULL DEFAULT ARRAY['profile:me', 'profile:games']::text[],
  connected_at timestamptz NOT NULL DEFAULT now(),
  last_synced_at timestamptz NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT user_itch_connections_itch_user_id_key
    UNIQUE (itch_user_id),

  CONSTRAINT user_itch_connections_itch_user_id_pos_chk
    CHECK (itch_user_id > 0),

  CONSTRAINT user_itch_connections_username_len_chk
    CHECK (char_length(btrim(itch_username)) BETWEEN 1 AND 120),

  CONSTRAINT user_itch_connections_display_name_len_chk
    CHECK (itch_display_name IS NULL OR char_length(itch_display_name) <= 140),

  CONSTRAINT user_itch_connections_profile_url_chk
    CHECK (
      itch_profile_url IS NULL
      OR (char_length(itch_profile_url) <= 300 AND itch_profile_url ~* '^https://')
    ),

  CONSTRAINT user_itch_connections_cover_url_chk
    CHECK (
      itch_cover_url IS NULL
      OR (char_length(itch_cover_url) <= 500 AND itch_cover_url ~* '^https://')
    )
);

-- ============================================================================
-- 2. public.user_itch_oauth_tokens (STRICT server-only encrypted token store)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_itch_oauth_tokens (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  encrypted_access_token text NOT NULL,
  token_key_version smallint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT user_itch_oauth_tokens_format_chk
    CHECK (encrypted_access_token ~ '^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$'),

  CONSTRAINT user_itch_oauth_tokens_key_version_pos_chk
    CHECK (token_key_version >= 1)
);

-- ============================================================================
-- 3. updated_at triggers (SECURITY INVOKER, locked search_path)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_user_itch_updated_at()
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

DROP TRIGGER IF EXISTS trg_user_itch_connections_updated_at ON public.user_itch_connections;
CREATE TRIGGER trg_user_itch_connections_updated_at
  BEFORE UPDATE ON public.user_itch_connections
  FOR EACH ROW
  EXECUTE FUNCTION public.set_user_itch_updated_at();

DROP TRIGGER IF EXISTS trg_user_itch_oauth_tokens_updated_at ON public.user_itch_oauth_tokens;
CREATE TRIGGER trg_user_itch_oauth_tokens_updated_at
  BEFORE UPDATE ON public.user_itch_oauth_tokens
  FOR EACH ROW
  EXECUTE FUNCTION public.set_user_itch_updated_at();

-- ============================================================================
-- 4. Row Level Security & Privilege Lockdown
-- ============================================================================

-- 4a. user_itch_connections: owner-only SELECT; all mutations via server/service_role only.
ALTER TABLE public.user_itch_connections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_itch_connections_select_own ON public.user_itch_connections;
CREATE POLICY user_itch_connections_select_own
  ON public.user_itch_connections
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON TABLE public.user_itch_connections FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.user_itch_connections TO authenticated;

-- 4b. user_itch_oauth_tokens: ZERO client access (no policies + REVOKE ALL).
ALTER TABLE public.user_itch_oauth_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_itch_oauth_tokens FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_itch_oauth_tokens_select_own ON public.user_itch_oauth_tokens;
DROP POLICY IF EXISTS user_itch_oauth_tokens_all ON public.user_itch_oauth_tokens;

REVOKE ALL ON TABLE public.user_itch_oauth_tokens FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 5. Compatibility with profile_itch_games (allow 'oauth_import' source)
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'profile_itch_games'
  ) THEN
    ALTER TABLE public.profile_itch_games
      DROP CONSTRAINT IF EXISTS profile_itch_games_source_chk;
    ALTER TABLE public.profile_itch_games
      ADD CONSTRAINT profile_itch_games_source_chk
      CHECK (source IN ('url_import', 'manual', 'oauth_sync', 'oauth_import'));
    -- ITCH-SEC-FIX-1: thumbnails restricted to itch.io CDNs (no tracking pixels on public profiles).
    ALTER TABLE public.profile_itch_games
      DROP CONSTRAINT IF EXISTS profile_itch_games_thumbnail_url_chk;
    ALTER TABLE public.profile_itch_games
      ADD CONSTRAINT profile_itch_games_thumbnail_url_chk
      CHECK (
        thumbnail_url IS NULL
        OR (
          char_length(thumbnail_url) <= 500
          AND thumbnail_url ~* '^https://(img\.itch\.zone|cdn\.itch\.io)/'
        )
      );
  END IF;
END;
$$;
