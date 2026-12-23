-- S8-HYBRID-BACK: squad listing customization (Option C hybrid).
-- card_style: 'banner' (current engine/genre banner) or 'minimal' (4 px accent bar).
-- accent_color: DS palette slug, no free hex.
-- listing_tags: up to 4 slugs from a strict allowlist.
-- Idempotent. Existing rows get card_style = 'banner', accent_color = 'teal', listing_tags = '{}'.

ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS card_style text NOT NULL DEFAULT 'banner';

ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS accent_color text NOT NULL DEFAULT 'teal';

ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS listing_tags text[] NOT NULL DEFAULT '{}';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.teams'::regclass AND conname = 'teams_card_style_check'
  ) THEN
    ALTER TABLE public.teams
      ADD CONSTRAINT teams_card_style_check CHECK (card_style IN ('banner', 'minimal'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.teams'::regclass AND conname = 'teams_accent_color_check'
  ) THEN
    ALTER TABLE public.teams
      ADD CONSTRAINT teams_accent_color_check CHECK (
        accent_color IN ('teal', 'lavender', 'amber', 'rose', 'sky', 'neutral')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.teams'::regclass AND conname = 'teams_listing_tags_max_check'
  ) THEN
    ALTER TABLE public.teams
      ADD CONSTRAINT teams_listing_tags_max_check CHECK (cardinality(listing_tags) <= 4);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.teams'::regclass AND conname = 'teams_listing_tags_allowlist_check'
  ) THEN
    -- array_position also rejects NULL elements, which `<@` alone would let through.
    ALTER TABLE public.teams
      ADD CONSTRAINT teams_listing_tags_allowlist_check CHECK (
        listing_tags <@ ARRAY[
          '2d', '3d', 'pixel-art', 'cozy', 'horror',
          'narrative', 'puzzle', 'beginner-friendly', 'voice-chat', 'async-friendly'
        ]::text[]
        AND array_position(listing_tags, NULL) IS NULL
      );
  END IF;
END $$;

-- S7 (20261120140000) replaced table SELECT with per-column grants, so new
-- columns are not readable until granted explicitly. All three are public data.
GRANT SELECT (card_style, accent_color, listing_tags) ON TABLE public.teams TO anon, authenticated;
