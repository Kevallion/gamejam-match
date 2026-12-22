# ITCH-BACK-1 — Shipped itch.io Games Backend Contract

## Branch & Migration
- **Branch:** `feat/s7-itch-back` (based on `origin/master` `155e210`)
- **SQL Migration (NOT applied to DB):** `supabase/migrations/20261222191000_profile_itch_games.sql`
  - Table: `public.profile_itch_games` (FK `user_id -> public.profiles(id) ON DELETE CASCADE`)
  - Unique per user: `UNIQUE (user_id, itch_creator, itch_slug)`
  - RLS: public `SELECT` (`anon`, `authenticated`); `INSERT` / `UPDATE` / `DELETE` restricted to `user_id = auth.uid()`.
  - Graceful pre-migration fallback: `getProfileItchGames()` and `listMyItchGames()` return `[]` if the table does not exist yet; write actions return `code: "MIGRATION_PENDING"`.

## Files Implemented
- `lib/itch-game-url.ts` — Strict SSRF-safe URL parser (`parseItchGameUrl`), itch.io CDN thumbnail validator (`validateItchThumbnailUrl`), redirect validator (`resolveSafeItchRedirectTarget`), and fallback title helper.
- `lib/itch-game-metadata.ts` — Safe metadata fetcher (`fetchItchGameMetadata`) with `data.json` -> HTML OpenGraph fallback, `redirect: "manual"` (max 1 validated `*.itch.io` hop), 6s timeout, 256 KB JSON / 512 KB HTML size caps, and graceful HTTP 429 / outage fallback.
- `lib/itch-games-schema.ts` — Zod v4 schemas & `ProfileItchGame` type (max 12 games/profile).
- `lib/itch-games.ts` — Server-side read helper `getProfileItchGames(userId)`.
- `app/actions/itch-games-actions.ts` — Authenticated Server Actions:
  - `previewItchGameUrl(rawUrl)`
  - `listMyItchGames()`
  - `importItchGame(input)` (supports `skipFetch: true` or manual overrides when itch.io returns 429)
  - `updateItchGame(input)`
  - `reorderItchGames({ orderedIds })`
  - `deleteItchGame({ id })`
- `notes/itch-oauth-scoping.md` — OAuth 2.0 PKCE architecture & checklist for Wisllor.
- `scripts/test-itch-games.mjs` — Unit tests (URL, SSRF, redirects, metadata, 429 fallback, size cap, Zod schemas).
