-- ONB-BACK-1 (S5): Add progressive onboarding step tracking on public.profiles.
--
-- Step scale:
--   0 = not started
--   1 = role / identity step saved
--   2 = engine / skills / experience step saved
--   3 = availability / language / links step saved
--   4 = onboarding completed (mirrors has_completed_onboarding = true)
--
-- Safe & idempotent: can be re-run without error. Does NOT modify RLS policies
-- (authenticated users already have own-row SELECT/UPDATE on public.profiles).

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS onboarding_step smallint NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_onboarding_step_range_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_onboarding_step_range_check
      CHECK (onboarding_step >= 0 AND onboarding_step <= 4);
  END IF;
END
$$;

-- Backfill already-completed accounts so resume logic never restarts them.
UPDATE public.profiles
SET onboarding_step = 4
WHERE has_completed_onboarding = true
  AND onboarding_step < 4;

COMMENT ON COLUMN public.profiles.onboarding_step IS
  'Progressive onboarding step progress (0=not started, 1=role, 2=skills, 3=availability, 4=completed).';
