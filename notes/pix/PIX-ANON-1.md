# PIX-ANON-1 — visitor 42501 on team_members and profiles

Date: 2 December 2026 (Europe/Paris)
Branch: `fix/anon-team-members` (worktree `E:\wislo\Documents\GitHub\gamejam-match-pixanon`)
Base: `origin/master` = `2a9834807d85beb5bdd8111f07b085e8f95cd7b2` (verified after fetch, exact match)
Ticket: Wisllor, 2/12 8h21, relayed verbatim by Capitaine — remove anon calls to `team_members` and `profiles`, use the planned functions, no GRANT.

## Status

Code and the new RPC migration are on this branch. `tsc`, lint (0 errors, 10 pre-existing warnings) and `npm run build` passed in the worktree (build used placeholder `NEXT_PUBLIC_SUPABASE_*` values because this worktree has no env files; `.env` was never read).

`get_public_profile_displays` was applied on **staging only** (`adtczdgkcaaiveanjlqm`) so the preview can be verified. It was **not** applied on production (`loegnuaklxacxfkjcvdr`). No table GRANT, no column GRANT, no RLS change, no prod migration.

## Catalog (read-only, no user rows)

### `get_team_member_counts` (already in prod and staging)

From `supabase/migrations/20261120140000_profiles_rls_lockdown.sql` and a read-only catalog check on prod:

- Signature: `get_team_member_counts(p_team_ids uuid[])` returns `TABLE(team_id uuid, member_count integer)`
- `SECURITY DEFINER`, `STABLE`, `search_path` `'public', 'pg_temp'`
- `EXECUTE` granted to `anon`, `authenticated`, `service_role`

The front end already had `fetchTeamMemberCounts` + `anonymousMemberRows` in `lib/team-member-counts.ts`. The bug was that visitor paths still issued a `team_members(...)` embed first, which logged Postgres `42501` even when a fallback then succeeded.

### Public profile fields (avatar, display name)

Migrations, prod, and staging (before this ticket) had **no** public profile RPC and **no** public view. The only nearby public RPC is `get_public_availability_posts`. Anon has no table or column `SELECT` on `profiles`. Authenticated has column `SELECT` on public-ish columns including `username` and `avatar_url`.

**Case that applies:** a new minimal RPC was added in the branch. It is applied on staging only. It still needs Wisllor's approval before any prod apply.

Staging catalog after apply:

- `public.get_public_profile_displays(p_user_ids uuid[])` returns `TABLE(id uuid, username text, avatar_url text)`
- `SECURITY DEFINER`, `STABLE`, `search_path=""`
- `EXECUTE`: `anon`, `authenticated`, `service_role` (and owner `postgres`). `PUBLIC` was revoked.
- Anon still has no `SELECT` on `profiles` or `team_members` (table or column). No RLS policies were changed.

## Code changes

- `app/page.tsx` — featured squads no longer embed `team_members(count)`; always list teams then `fetchTeamMemberCounts`. `countOnboardedJammers` no longer falls back to `.from("profiles")`; if `count_onboarded_jammers` fails it returns `{ count: null }`.
- `components/team-grid.tsx` — `attachOwnerProfiles` uses `fetchPublicProfileDisplays`. `fetchPage` calls `getSession()` first: signed-in keeps the `team_members(id, role, user_id)` embed (filled-role keys); signed-out never embeds, uses the listing + `fetchTeamMemberCounts` + `anonymousMemberRows`.
- `lib/fetch-public-teams.ts` — unused on this branch but was an anon landmine; now uses `TEAMS_PUBLIC_COLUMNS` (no embed), the counts RPC, and `fetchPublicProfileDisplays`.
- `app/teams/[id]/team-page-client.tsx` — `getSession()` first; signed-in path keeps the embed; signed-out path selects `TEAMS_READABLE_COLUMNS` only, then attaches `anonymousMemberRows` via the counts RPC. Member roster profile maps still use `fetchProfilesMap` only when a session exists.
- `app/jammer/[userId]/page.tsx` — `generateMetadata` uses `createAnonClient()` + `fetchPublicProfileDisplays` (was `createClient()` + `.from("profiles").select("username")`, which is server-side-as-anon for visitors). The page body still gates on `getUser()` and shows `SignedOutNotice` to visitors.
- `lib/public-profile-displays.ts` — new helper around the RPC; empty map on error.
- `supabase/migrations/20261202100000_get_public_profile_displays.sql` — proposed RPC (public columns only, `SECURITY DEFINER`, `search_path=''`, `LIMIT 200`, idempotent `CREATE OR REPLACE`). `GRANT EXECUTE` on the function only; no table GRANT.

## Other direct `team_members` / `profiles` calls

Classified after a full-tree search (`Select-String` / `git grep`). “Anon” means a signed-out visitor or a server client with the anon key and no user session.

### Fixed on this branch (were hit by anon / server-as-anon)

| Location | Before | After |
| --- | --- | --- |
| `app/page.tsx` featured list | embed `team_members(count)` | `fetchTeamMemberCounts` |
| `app/page.tsx` jammer counter | fallback `.from("profiles")` | RPC only, no table fallback |
| `components/team-grid.tsx` `fetchPage` | embed first for everyone | embed only if signed in |
| `components/team-grid.tsx` `attachOwnerProfiles` | `fetchProfilesMap` | `fetchPublicProfileDisplays` |
| `lib/fetch-public-teams.ts` | embed + direct profiles | counts RPC + public displays RPC |
| `app/teams/[id]/team-page-client.tsx` | embed first for everyone | embed only if signed in |
| `app/jammer/[userId]/page.tsx` `generateMetadata` | `.from("profiles").select("username")` as anon | `fetchPublicProfileDisplays` |

### Remaining direct calls — not used by anon (session, owner, or admin client)

These still touch the tables directly. They are behind `getSession` / `getUser`, a server action with a user, or the service-role/admin client. Left unchanged.

- `app/jammer/[userId]/page.tsx` body (~98, ~105, ~161, ~218): profiles + `team_members` after `getUser()`; visitors get `SignedOutNotice`.
- `components/team-grid.tsx` ~282 and ~313: recommended path returns if there is no session; then reads the viewer's own profile and embeds `team_members` for recommended ids.
- `components/navbar.tsx` ~107: `.from("profiles")` only after `authUser` is set; returns immediately if signed out.
- `components/directory-grid.tsx` ~177: `team_members` after a user id check (returns if none).
- `components/members-grid.tsx` ~91: `team_members` inside `if (userId)`.
- `components/join-team-modal.tsx` ~135, ~257 (`team_members`) and ~184, ~282 (`profiles`): after a session.
- `app/teams/[id]/manage/page.tsx` ~206, ~314 (`team_members`) and `fetchProfilesMap` ~226: manage page, authenticated.
- `app/teams/[id]/team-page-client.tsx` ~217 (`team_members`) and `fetchProfilesMap` ~185 (session only) / ~242 (member path).
- `components/dashboard-client.tsx` ~863, ~966 (`team_members` embed/select) and several `.from("profiles")` (~868, ~873, ~919, ~988, ~1107): logged-in dashboard.
- `components/team-chat.tsx` ~91 `fetchProfilesMap`, ~107 `team_members`: team chat, authenticated.
- `components/availability-form.tsx`, `create-team-form.tsx`, `gamification-dashboard.tsx`, `monthly-kudos-leaderboard.tsx`, `post-action-onboarding.tsx`, `profile-gamification.tsx`: profile reads/writes in signed-in UI.
- `app/actions/*` (`auth-actions`, `availability-actions`, `email-preferences-actions`, `gamification-actions`, `invite-actions`, `onboarding-actions`, `profile-settings-actions`, `team-actions`, `team-membership-actions`): server actions with a user or admin client.
- `app/api/admin/broadcast-jam/route.ts`, `app/api/cron/jam-reminders/route.ts`, `app/auth/callback/route.ts`, `app/invitation/[requestId]/page.tsx`: admin/cron/callback/invitation paths, not the public visitor list.
- `lib/profiles.ts`, `lib/profile-discord.ts`, `lib/matchmaking.ts`, `lib/queries.ts`, `lib/gamification.ts`, `lib/kudos-collaboration.ts`, `lib/email-preferences-server.ts`, `lib/email-unsubscribe.ts`, `lib/notifications-enriched.ts`, `lib/smart-match-new-team-email.ts`: helpers used from authenticated or admin callers. `fetchProfilesMap` itself still does `.from("profiles")` and must not be used on the anon path (callers above are session-gated).

### Unused leftover (not mounted, still a landmine if wired later)

- `app/teams/[id]/team-detail-client.tsx` (~69, ~77): `TEAMS_PUBLIC_WITH_MEMBERS` embeds `team_members(id, role, user_id)`; also `fetchProfilesMapWithDiscord`. `app/teams/[id]/page.tsx` renders `TeamPageClient`, not this component. `TEAMS_PUBLIC_WITH_MEMBERS` in `lib/teams-public.ts` is only referenced there.

## Preview and visitor check

- Commit: `79ac671ee814c1bfd3773632102eb5f15102b47c` (2 December 2026, 08:36:38 Europe/Paris). Pushed to `origin/fix/anon-team-members` only, no force.
- First Vercel deploy of this SHA (`dpl_APnHsVdd7W5j1XFagdv53USujHgG`) reached `ERROR` at `patchBuild` with `patch_build_5xx` after Next.js itself finished successfully (`Build Completed in /vercel/output [45s]`). Same SHA was redeployed as a preview (not production).
- READY deployment: `dpl_4KhbaBhrteyEPQUp5knBukDLxNB5`, READY at 2 December 2026, 08:41:26 Europe/Paris (UTC+1).
- Preview URLs (Vercel Authentication / SSO is on; a plain unauthenticated curl is redirected to `vercel.com/sso-api`):
  - Branch alias: https://gamejam-match-git-fix-anon-t-e67090-kevallionkpg-8780s-projects.vercel.app
  - Deployment: https://gamejam-match-43ara6otq-kevallionkpg-8780s-projects.vercel.app
- Visitor checks used a temporary Vercel share link only to get past SSO. No GameJamCrew session was used. The public anon key was read from the preview JS bundle, not from `.env`.

Results:

- `GET /` → 200, title `GameJamCrew | Find your perfect Game Jam Squad`. SSR shows `4 + Jammers` and `0 active squads`. No `42501` or `permission denied` in the HTML.
- `GET /teams` → 200, title `Find a Squad | GameJamCrew` (client-rendered grid). No `42501` in the HTML.
- Preview JS (teams chunk) calls `get_team_member_counts` and `get_public_profile_displays` on the signed-out path, then `anonymousMemberRows`. The `team_members(id, role, user_id)` embed is only in the signed-in `getSession()` branch and in the recommended path (also session-gated). `team_members(count)` is absent from that chunk.
- Preview points at staging `adtczdgkcaaiveanjlqm` (URL from the bundle).
- Anon REST, no user rows printed:
  - `GET /rest/v1/teams?select=id,team_name,expires_at&expires_at=gt.<now>` → 200, `content-range: */0`, empty list, no `42501`. Matches a catalog count of 0 teams on staging (so captain names and avatars cannot be confirmed on real cards).
  - `POST /rpc/get_team_member_counts` with `p_team_ids: []` → 200, `[]`, no `42501`.
  - `POST /rpc/get_public_profile_displays` with a dummy uuid → 200, `[]`, no `42501`.
  - `POST /rpc/count_onboarded_jammers` → 200, `4` (matches the home counter).
  - Negative controls still denied, as intended: `select=id,team_members(count)` → 401 / `42501 permission denied for table team_members`; `GET /rest/v1/profiles?select=id,username,avatar_url` → 401 / `42501 permission denied for table profiles`.

The profiles RPC is created, applied on staging only, and still needs Wisllor's approval before any production apply.

## Constraints

- No GRANT on tables or columns. `GRANT EXECUTE` on the new function only, same pattern as `get_team_member_counts`.
- No RLS change.
- No production migration or apply.
- `.env` files were not read.
- No user rows were selected (catalog, grants, and function metadata only).
- Main repo working tree and the ds20 worktree were not modified.
- No PR, no merge, no force-push. Push is only `origin/fix/anon-team-members`.