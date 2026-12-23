-- BATCH-BACK-1: squad cover by game genre.
-- cover_mode: 'engine' (default, engine art) or 'genre' (game_genre art).
-- Idempotent. Existing rows get cover_mode = 'engine', game_genre = NULL.

ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS cover_mode text NOT NULL DEFAULT 'engine';

ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS game_genre text NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.teams'::regclass AND conname = 'teams_cover_mode_check'
  ) THEN
    ALTER TABLE public.teams
      ADD CONSTRAINT teams_cover_mode_check CHECK (cover_mode IN ('engine', 'genre'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.teams'::regclass AND conname = 'teams_game_genre_check'
  ) THEN
    ALTER TABLE public.teams
      ADD CONSTRAINT teams_game_genre_check CHECK (
        game_genre IS NULL OR game_genre IN (
          'platformer', 'cozy', 'horror', 'rpg', 'puzzle', 'scifi',
          'arcade', 'narrative', 'strategy', 'rhythm', 'shooter', 'survival'
        )
      );
  END IF;

  -- Safe: every existing row is 'engine' (column default), so this holds.
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.teams'::regclass AND conname = 'teams_cover_genre_required_check'
  ) THEN
    ALTER TABLE public.teams
      ADD CONSTRAINT teams_cover_genre_required_check CHECK (cover_mode <> 'genre' OR game_genre IS NOT NULL);
  END IF;
END $$;

-- S7 (20261120140000) replaced table SELECT with per-column grants, so new
-- columns are not readable until granted explicitly. Both are public data.
GRANT SELECT (cover_mode, game_genre) ON TABLE public.teams TO anon, authenticated;
