# S7-S9-S10-BACK: profile customization, jam bookmarks/ICS/reminders, squad workspace

Branch `feat/s7-s9-s10-back` from `origin/master` `36bab47`. Local commit only: not pushed, no PR, worktree `E:\wislo\Documents\GitHub\gjm-s7-s9-s10-back` kept.

## Prod deployment order (CRITICAL)

Apply these 3 idempotent migrations on **production (`loegnuaklxacxfkjcvdr`)** **BEFORE** merging this branch into `master`:
1. `supabase/migrations/20261223225006_s7_profile_customization.sql`
2. `supabase/migrations/20261223225013_s9_jam_bookmarks_reminders.sql`
3. `supabase/migrations/20261223225025_s10_squad_workspace.sql`

All 3 have been applied and verified on **staging (`adtczdgkcaaiveanjlqm`)** only. Prod (`loegnuaklxacxfkjcvdr`) was not touched (verified read-only: 0 of the 3 migrations/tables/columns present).

---

## 1. S7: Visual profile customization

- **Migration**: `20261223225006_s7_profile_customization.sql` (staging version `20261223225006`).
  - `banner_preset text NOT NULL DEFAULT 'none'` CHECK (`none`, `teal-grid`, `lavender-wave`, `amber-dots`, `rose-horizon`, `sky-nodes`, `neutral-slate`).
  - `profile_accent text NOT NULL DEFAULT 'teal'` CHECK (`teal`, `lavender`, `amber`, `rose`, `sky`, `neutral`).
  - `profile_section_order text[] NOT NULL DEFAULT ARRAY['about','games','squads','badges']::text[]` CHECK (`cardinality <= 4`, allowlist of the 4 sections, `array_position(..., NULL) IS NULL`).
  - `GRANT SELECT (banner_preset, profile_accent, profile_section_order) ON TABLE public.profiles TO anon, authenticated`.
  - Staging check: 5/5 existing profiles at defaults; column SELECT grants true for `anon` and `authenticated`.
- **`get_public_profile_displays` finding**: the RPC returns compact `(id, username, avatar_url)` for list/card embeds and was intentionally left unchanged so existing callers do not break. Authenticated profile pages read `public.profiles` directly (policy `profiles_select_authenticated`) and can select `PROFILE_STYLE_COLUMNS` (`"banner_preset, profile_accent, profile_section_order"`). Note: `profiles` RLS only permits `authenticated` SELECT; if an anonymous public profile page later needs these fields, expose them via a dedicated public profile RPC.
- **Contract for Sentinelle**:
  - Action: `updateProfileCustomization(input)` in `app/actions/profile-style-actions.ts` (auth required, updates `.eq("id", user.id)` only, graceful `isMissingColumnError` handling).
  - Constants/schema: `lib/profile-style-schema.ts` (`BANNER_PRESETS`, `DEFAULT_BANNER_PRESET`, `PROFILE_ACCENTS`, `DEFAULT_PROFILE_ACCENT`, `PROFILE_SECTIONS`, `DEFAULT_PROFILE_SECTION_ORDER`, `PROFILE_STYLE_COLUMNS`).
  - Input (camelCase) -> DB / `ProfileRow` (snake_case):
    - `bannerPreset?` -> `banner_preset`
    - `profileAccent?` -> `profile_accent`
    - `profileSectionOrder?` -> `profile_section_order` (deduplicated preserving order; omitted sections stay omitted; omitted field leaves DB value unchanged).

---

## 2. S9: Jam bookmarks, reminders & `.ics` export

- **Migration**: `20261223225013_s9_jam_bookmarks_reminders.sql` (staging version `20261223225013`).
  - Table `public.jam_bookmarks` with `UNIQUE (user_id, jam_slug)`, indexes `(user_id, starts_at)` and `(starts_at)`.
  - Strict RLS (`(SELECT auth.uid()) = user_id` for `authenticated`), `REVOKE ALL FROM anon, public`.
- **Actions** (`app/actions/jam-bookmark-actions.ts`, schema `lib/jam-bookmarks-schema.ts`):
  - `listMyJamBookmarks()` -> `{ success, bookmarks }` ordered by `starts_at ASC NULLS LAST, created_at DESC`.
  - `toggleJamBookmark({ jamSlug, jamTitle, startsAt?, endAt?, jamUrl?, reminder7d?, reminder1d? })` -> `{ success, bookmarked, bookmark? }`. Validates `jamUrl` with `toSafeExternalUrl`.
  - `updateJamBookmarkReminders({ jamSlug, reminder7d?, reminder1d? })` -> `{ success, bookmark }`.
- **`.ics` export**:
  - `lib/jam-ics.ts` (`buildJamIcs`, RFC 5545, UTC `YYYYMMDDTHHMMSSZ`, CRLF `\r\n`, text escaping, 75-octet folding, +24h fallback when `endAt` is missing/invalid, safe filename, CRLF injection stripped).
  - Route `GET /api/jams/[slug]/ics` (`app/api/jams/[slug]/ics/route.ts`): reads `public.upcoming_jams` (`itch_id, title, url, image_url, host, start_at, end_at, joined_count`), resolves slug via `findMatchingJamRow` + `resolveJamSlug`, returns `text/calendar; charset=utf-8` with `Content-Disposition: attachment; filename="<slug>.ics"`, or 404 if not found / no `start_at`.
- **Cron** (`app/api/cron/jam-reminders/route.ts`):
  - Keeps `CRON_SECRET` Bearer auth and existing `external_jams` 7-day broadcast (no longer returns early before bookmarks when `external_jams` has 0 rows).
  - Personal bookmark windows (daily cron):
    - **1-day**: `starts_at > now` and `starts_at <= now + 36h`, `reminder_1d = true`, `reminded_1d_at IS NULL`.
    - **7-day**: `starts_at > now + 36h` and `starts_at <= now + 8d`, `reminder_7d = true`, `reminded_7d_at IS NULL` (excludes jams already in the 1-day window to avoid firing both at once).
  - Inserts into `notifications` (`type: "jam_reminder"`, `link: "/jams/<jam_slug>"`), and sets `reminded_1d_at` / `reminded_7d_at` only after insert succeeds. Gracefully skips if `jam_bookmarks` table is missing pre-migration.

---

## 3. S10: Collaborative squad workspace

- **`public.is_team_owner_or_member` verified on staging**: `is_team_owner_or_member(p_team_id uuid) RETURNS boolean` (`SECURITY DEFINER`, `SET search_path = 'public'`), true when `auth.uid()` is `teams.user_id` or in `team_members`.
- **Migration**: `20261223225025_s10_squad_workspace.sql` (staging version `20261223225025`).
  - Tables `public.team_tasks`, `public.team_notes`, `public.team_links` (all `team_id REFERENCES public.teams(id) ON DELETE CASCADE`), indexes `(team_id, position, created_at)`, `(team_id, updated_at DESC)`, `(team_id, created_at)`, `updated_at` trigger on tasks & notes.
  - Strict RLS gated by `public.is_team_owner_or_member(team_id)` (`WITH CHECK` on INSERT/UPDATE), `REVOKE ALL FROM anon, public`. `team_links` has no UPDATE policy (RLS denies UPDATE).
  - **Realtime**: `team_tasks`, `team_notes`, `team_links` added to `supabase_realtime` publication on staging (verified). Front can subscribe to postgres_changes filtered by `team_id=eq.<id>` (RLS enforces membership).
  - **Staging isolation test** (transactional rollback, 0 rows left): owner sees task (1), non-member sees 0, `anon` raises `insufficient_privilege`.
- **Actions** (`app/actions/team-workspace-actions.ts`, schema `lib/team-workspace-schema.ts`):
  - `getTeamWorkspace(teamId)` -> `{ success, workspace: { tasks, notes, links } }`
  - `createTeamTask`, `updateTeamTask`, `deleteTeamTask` (validates `assigneeId` is team owner or member when non-null)
  - `createTeamNote`, `updateTeamNote`, `deleteTeamNote`
  - `createTeamLink`, `deleteTeamLink` (validates `url` with `toSafeExternalUrl`)
  - Every action verifies `auth.getUser()` + squad membership, and filters updates/deletes by both `id` and `team_id`.

## Verification

- `node scripts/test-s7-s9-s10-back.mjs`: 12/12 pass
- `node scripts/test-s8-style-back.mjs`: 12/12 pass
- `node scripts/test-batch-back-1.mjs`: 23/23 pass
- `eslint` on all new/touched files: 0 errors
- `tsc --noEmit`: 0 errors
- `next build --webpack` (placeholder env in process only): pass
- Zero changes in `components/**`, `public/art/`, `lib/v4-art.ts`.
