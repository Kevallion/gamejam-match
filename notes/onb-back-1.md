# ONB-BACK-1 — Progressive Onboarding Backend Contract (S5)

- **Branch:** `feat/s5-onboarding-back` (based on `origin/master` `155e210`)
- **SQL Migration (READY, NOT applied to staging/prod):**
  `supabase/migrations/20261222190000_onboarding_progressive_step.sql`
  - Adds `public.profiles.onboarding_step smallint NOT NULL DEFAULT 0` with `CHECK (onboarding_step >= 0 AND onboarding_step <= 4)`.
  - Idempotently backfills `onboarding_step = 4` where `has_completed_onboarding = true`.
  - Server actions gracefully fall back via `isMissingColumnError` if the migration is not yet applied.

## Server Actions (`app/actions/onboarding-actions.ts`)

1. **`getOnboardingProgress(): Promise<GetOnboardingProgressResult>`**
   - Read-only resume helper for the signed-in user: returns `hasCompletedOnboarding`, `onboardingStep` (`0..4`), saved profile fields, `discordUsername` (from `profile_discord_usernames`), and `roles` (from `profile_roles`).

2. **`saveOnboardingStep(input: SaveOnboardingStepInput): Promise<SaveOnboardingStepResult>`**
   - Discriminated union on `step` (`lib/onboarding-steps-schema.ts`), plus typed wrappers:
     - `saveOnboardingRoleStep({ username?, roles })` → step `1`
       - `roles`: 1–2 unique roles from `ROLE_OPTIONS`, each with `experienceLevel` (`EXPERIENCE_OPTIONS`) and exactly one `isPrimary: true`. Atomically written via `replace_own_profile_roles` RPC; mirrors primary role & experience onto `profiles` (`role`, `default_role`, `main_role`, `experience`, `experience_level`).
       - Optional `username`: validated with `NOM-1` (`resolveUsernameSubmission`: 3–20 chars when changed, unchanged legacy usernames preserved).
     - `saveOnboardingSkillsStep({ defaultEngine?, programmingLanguages?, experienceLevel?, jamStyle? })` → step `2`
       - Strict enum validation against `ENGINE_OPTIONS`, `PROGRAMMING_LANGUAGE_OPTIONS` (max 10), `EXPERIENCE_OPTIONS`, `JAM_STYLE_OPTIONS`.
     - `saveOnboardingAvailabilityStep({ defaultLanguage?, availability?, bio?, discordUsername?, portfolioUrl? })` → step `3`
       - Strict `LANGUAGE_OPTIONS`, length caps (`availability` ≤ 240, `bio` ≤ 500, `discordUsername` ≤ 100), `portfolioUrl` validated via `SEC-BACK-1` (`validatePortfolioUrl`, `http:`/`https:` only).
     - `finalizeProgressiveOnboarding({ username?, publishImmediately?, availability? })` → step `4`
       - Verifies required `username` (`NOM-1`) and at least one configured role (`INCOMPLETE_PROFILE` if missing).
       - Marks `has_completed_onboarding = true`, `onboarding_version = CURRENT_ONBOARDING_VERSION`, `onboarding_step = 4`.
       - **ONB-3 & idempotency:** intermediate steps (`role`, `skills`, `availability`) NEVER set `has_completed_onboarding = true` and NEVER call `awardXP`. On `"complete"`, `COMPLETE_PROFILE` XP and welcome email fire ONLY on first completion (`alreadyCompleted: true` on double-submit).

3. **`completeOnboarding(input: CompleteOnboardingInput)`**
   - Preserved 100% backward compatible for existing UI callers.
