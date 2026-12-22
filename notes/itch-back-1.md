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

## ITCH-SEC-FIX-1 hardening (Forge QA-ITCH-SEC-1)
- **DB cap:** `trg_profile_itch_games_cap` (BEFORE INSERT, SECURITY DEFINER, `pg_advisory_xact_lock` per user) rejects a 13th game with `check_violation` (23514), even via direct PostgREST or concurrent requests. Routes map 23514 to `409 LIMIT_REACHED`.
- **Source spoofing:** client RLS `INSERT` only allows `source IN ('url_import', 'manual')`; `trg_profile_itch_games_protect_identity` makes `user_id`, `source`, `itch_game_id`, `itch_url`, `itch_creator`, `itch_slug` immutable on UPDATE. `'oauth_import'` rows are written only by `POST /api/itch/games/import` through the service-role client, after `auth.getUser()` and server-side validation of the selected IDs.
- **Thumbnails:** SQL CHECK and `validateItchThumbnailUrl` both allow only `https://img.itch.zone/...` and `https://cdn.itch.io/...` (creator subdomains are rejected).
- **No implicit linking:** a `mode=login` callback completed while a session is active is rejected with `?itch_error=USE_LINK_MODE`; linking requires `mode=link`.
- **Sign-up rollback:** if saving the connection/token fails after `createUser`, the new auth user is deleted (best-effort) and the itch.io token revoked.
- **Account deletion:** `deleteUserAccount` skips the Resend goodbye email for non-routable `.invalid` addresses (`isNonRoutableEmail`).
