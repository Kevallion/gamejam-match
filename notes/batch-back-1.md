# BATCH-BACK-1: team creation guide email + team cover by genre (backend)

Branch `feat/mail-guide-and-genre-back` from `origin/master` `69455ba`. Local commit only (not pushed).

## 1. Team creation guide email

- Renderer: `lib/team-creation-email.ts` (`buildTeamCreationFollowUpEmail`, pure, testable), from the validated mockup `team-creation-guide.html`.
- Sender: `sendTeamCreationFollowUp(to, details, recipientUserId)` in `lib/mail.ts`. It still goes through `sendEmailWithLayout` / `getEmailLayout` (header, footer, socials, signed unsubscribe link), category `matching_announcements`, `FROM_EMAIL`, `DEFAULT_REPLY_TO`.
- Subject (exact): `Your squad is live: 3 quick steps to fill it`.
- `details`: `{ teamId, teamName, jamName?, engine?, language?, openRoles?, teamUrl? }`.
- Call site `createTeam` (`app/actions/create-team-actions.ts`): `jamName` = the jam name already saved as `teams.game_name` (the create form sends it; `teams.jam_id` references `public.external_jams(id)`, so no extra lookup is needed), `engine` / `language` / `openRoles` = labels from `lib/constants.ts`, `teamUrl` = `${getPublicSiteUrl()}/teams/${teamId}`.
- Safety:
  - Every user field is passed through `escapeHtml`.
  - `teamUrl` must be an absolute http(s) URL without credentials; otherwise it falls back to `${siteUrl}/teams/${encodeURIComponent(teamId)}`.
  - Long dashes (U+2013, U+2014) are replaced with `-` in the HTML and the text version.
  - Missing jam, engine, language or roles are dropped cleanly (no empty parentheses, "null" or "undefined").
- A plain-text version is built (`text`), but `sendEmailWithLayout` currently sends HTML only, as all other emails do.
- `RESEND_API_KEY` on Vercel `gamejam-match`: **absent in Preview** (present in Production and Development). Preview deployments will not send this email.

## 2. Team cover by genre

- Migration `supabase/migrations/20261223171427_team_cover_genre.sql` (idempotent):
  - `cover_mode text NOT NULL DEFAULT 'engine'`, CHECK `teams_cover_mode_check` (`engine`, `genre`).
  - `game_genre text NULL`, CHECK `teams_game_genre_check` (12 slugs).
  - Cross-column CHECK `teams_cover_genre_required_check`: `cover_mode <> 'genre' OR game_genre IS NOT NULL` (safe, every existing row is `engine`).
  - `GRANT SELECT (cover_mode, game_genre) ON public.teams TO anon, authenticated`: required since S7 (`20261120140000`) uses per-column SELECT grants. Without it the new columns are unreadable through the API.
- Applied on **staging `adtczdgkcaaiveanjlqm` only** (version `20261223171427`), 23 Dec 2026 ~18:14 Paris time (UTC+1). Verified: both columns, 3 constraints and SELECT grants to anon and authenticated present; 3/3 existing rows are `engine`. **Prod `loegnuaklxacxfkjcvdr` untouched.**
- RPCs: no function in staging returns `public.teams` rows, and none of the migrations RPCs select an explicit teams column list that the UI uses for covers. Nothing to update.
- Constants and validation: `lib/team-cover-schema.ts` (`COVER_MODES`, `DEFAULT_COVER_MODE`, `GAME_GENRE_SLUGS`, `TEAM_COVER_COLUMNS`, `normalizeTeamCover`, `refineTeamCover`). `lib/v4-art.ts` not touched.
- Schemas (`lib/team-listing-schema.ts`): `createTeamFormSchema` and `updateTeamJamListingSchema` accept optional `coverMode` / `gameGenre`.
- Actions:
  - `createTeam` always writes `cover_mode` / `game_genre` (default `engine` / `null`).
  - `updateTeamJamListing` writes them only when the client sends `coverMode` or `gameGenre`, so older forms do not reset a cover.
  - Both retry without the cover columns when the DB has not migrated yet (`isMissingColumnError`), so this code is safe on prod before the migration.
- Selects: after the prod migration, `cover_mode, game_genre` were added to `TEAMS_READABLE_COLUMNS` (`lib/team-discord.ts`) and `TEAMS_PUBLIC_COLUMNS` (`lib/teams-public.ts`), and optional `cover_mode` / `game_genre` to `TeamRow` (`lib/db-types.ts`). Other teams selects in `lib/` and `app/actions/` only read ids, names or owners and do not need the cover.

## Contract for Sentinelle

- Write (create and edit forms, same payload for `createTeam` and `updateTeamJamListing`):
  - `coverMode?: "engine" | "genre"` (default `"engine"`; `""` / `null` mean `"engine"`).
  - `gameGenre?: GameGenreSlug | null`, one of `platformer, cozy, horror, rpg, puzzle, scifi, arcade, narrative, strategy, rhythm, shooter, survival`.
  - `coverMode: "genre"` without a valid `gameGenre` is rejected with "Pick a game genre for the genre cover." (field `gameGenre`).
  - With `coverMode: "engine"`, `gameGenre` is saved as `null`.
- Read: DB columns `cover_mode` (`'engine' | 'genre'`) and `game_genre` (slug or `null`). Import the slugs from `@/lib/team-cover-schema`. Treat a missing value as `engine`.

## Verification

- `node scripts/test-batch-back-1.mjs`: 23/23 pass (escaping on every field, safe URL, zero long dash in subject/HTML/text/layout, exact subject, footer and unsubscribe, fallbacks, cover rules, all 12 slugs, both Zod schemas).
- `npx eslint` on the touched files: 0 errors.
- `tsc --noEmit`: 0 errors.
- `next build --webpack` with placeholder env vars set in the process only: pass.
- No change to `components/**`, `public/art/**` or `lib/v4-art.ts`.

## Follow-up after approval (23 Dec 2026, 19:16 Paris time)

- Prod migration applied on **production `loegnuaklxacxfkjcvdr`** with `apply_migration` (recorded version `20261223181737 team_cover_genre`, 19:17 Paris time). The SQL is identical to the staging file (same MD5).
- Verified read-only on prod:
  - `cover_mode text NOT NULL DEFAULT 'engine'` and `game_genre text NULL`.
  - Constraints `teams_cover_mode_check`, `teams_game_genre_check`, `teams_cover_genre_required_check` (`cover_mode <> 'genre' OR game_genre IS NOT NULL`).
  - `has_column_privilege` SELECT = true for anon and authenticated on both columns.
  - 3 teams, all 3 with `cover_mode = 'engine'` and `game_genre` NULL.
- Branch rebased onto `origin/master` `459b768` without conflict.
- Not merged into `master` (handled by Capitaine).
