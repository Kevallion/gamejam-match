-- S7: visual profile customization (banner preset, accent color, section order).
-- Idempotent. Existing rows get banner_preset = 'none', profile_accent = 'teal',
-- profile_section_order = ARRAY['about','games','squads','badges'].

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS banner_preset text NOT NULL DEFAULT 'none';

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS profile_accent text NOT NULL DEFAULT 'teal';

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS profile_section_order text[] NOT NULL DEFAULT ARRAY['about','games','squads','badges']::text[];

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass AND conname = 'profiles_banner_preset_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_banner_preset_check CHECK (
        banner_preset IN (
          'none', 'teal-grid', 'lavender-wave', 'amber-dots',
          'rose-horizon', 'sky-nodes', 'neutral-slate'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass AND conname = 'profiles_profile_accent_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_profile_accent_check CHECK (
        profile_accent IN ('teal', 'lavender', 'amber', 'rose', 'sky', 'neutral')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass AND conname = 'profiles_section_order_max_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_section_order_max_check CHECK (cardinality(profile_section_order) <= 4);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass AND conname = 'profiles_section_order_allowlist_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_section_order_allowlist_check CHECK (
        profile_section_order <@ ARRAY['about','games','squads','badges']::text[]
        AND array_position(profile_section_order, NULL) IS NULL
      );
  END IF;
END $$;

-- S7 lockdown (20261120140000) uses per-column SELECT grants on public.profiles.
GRANT SELECT (banner_preset, profile_accent, profile_section_order) ON TABLE public.profiles TO anon, authenticated;
