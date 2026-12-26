# BACKLOG-TESTS-DEC25: drifting tests and backend hardening

Branch: `fix/backlog-and-tests` from `master` (`d7c0a98`).
No database migration. No `.env*` files were read.

## 1. Repaired test scripts

All seven scripts failed on `master` because later refactors changed source shape, cron wiring, or helper-based session checks. Security assertions were kept. Only the drifted snippets were updated.

### `scripts/test-create-team-dated.mjs`
- `createTeam` now inserts through `insert([{ ...teamData, ...extra }])` so cover and style columns can be retried. The test still requires a server-generated `teamId` and still forbids `insert(...).select(` (PostgREST `return=representation`).
- Jam date schema still calls `refineJamListingDates`, now from a combined `superRefine` that also runs `refineTeamCover`.
- Public squad dates moved to `SquadTitleV4` (`jamStartDate` / `jamEndDate`). The jammer profile now formats dates with `formatListingDatesLabel` and `formatJamCalendarDate`. Manage renew checks are unchanged.

### `scripts/test-create-team-insert.mjs`
- Same insert helper update. Still asserts S7 `REVOKE SELECT` on `public.teams` and the `discord_link` column guard.

### `scripts/test-jam-dates-optional.mjs`
- Schema snippet updated to `refineJamListingDates(data, ctx)`.
- Insert snippet updated to the spread helper, still without representation select.
- Local `defaultTeamExpiresAtIso` now matches `lib/jam-listing-dates.ts`: a dated listing expires at the end of the jam UTC calendar day.

### `scripts/test-nom-1.mjs`
- Name writes in `create-team-actions.ts` are now assigned on `teamData` / `listingPatch` and then inserted or updated. The writer scan still requires every username / team_name / game_name write to live in the three validated entry points.

### `scripts/test-sec-6.mjs`
- Daily itch sync is now `/api/cron/refresh-upcoming-jams`. The leftover `/api/cron/sync-itch-jams` route is no longer scheduled, and both routes still require `CRON_SECRET`.
- Import-jam cron gate, strict URL rules, and removal of `test-fetch-jams` are unchanged.

### `scripts/test-u2-3.mjs`
- Progressive onboarding wrappers call `saveOnboardingStep`, and squad workspace actions call `requireTeamMember`. Both helpers still call `auth.getUser()`. The public-action allowlist is unchanged.

### `scripts/test-usage-2.mjs`
- Scheduled crons are now cleanup, jam-reminders, and refresh-upcoming-jams. Each remaining cron route, including leftover `sync-itch-jams`, still checks `CRON_SECRET`.
- The header avatar is an account menu button. Menu links still use `prefetch={false}`.

## 2. Backend fixes

### `app/api/auth-url/route.ts`
- `next` is passed through `safeRelativeNextPath(..., "/")`.
- Origin is no longer taken from the `Origin` header. The route uses `NEXT_PUBLIC_SITE_URL` after `new URL(...).origin`, then `new URL(request.url).origin`, then `http://localhost:3000`.
- Clients receive `"Could not start sign-in."`. The server logs only `{ code, status }`.

### `app/(app)/teams/[id]/manage/manage-client.tsx`
- Renew failures no longer show raw Supabase `error.message`. The toast uses a generic retry description.

### `app/actions/invite-actions.ts`
- Insert failures return clean English copy (`Could not send the invitation.` or the existing duplicate-invitation message). The server logs `{ code }` only.

### `lib/notifications-enriched.ts`
- Adjacent repeated labels such as `Captain · Captain` are collapsed when a notification is normalized.
- `team_invitation` rows whose join request is no longer `pending` are dropped from the feed, matching the existing `application_received` rule.

### `lib/team-notifications.ts`
- Roster-complete reward summaries also collapse repeated labels before insert.
- When an invitation is accepted, the invitee's stale `team_invitation` notification for that request is deleted.
- `player_joined` now stores `join_request_id` so later cleanup can target the same request.

## 3. Audit of existing protections

### HMAC Buy Me a Coffee webhook
Status: already in place. `verifyBuyMeACoffeeSignature` computes HMAC-SHA256 over the raw body and compares with `timingSafeEqual`. Production rejects a missing `BUYMEACOFFEE_WEBHOOK_SECRET`. No code change.

### Notification rate limits
Status: already in place, no migration needed.
- `insertNotification` dedupes selected types for 3 minutes per user, team, sender, and join request.
- Kick notices skip a repeat within 60 seconds.
- Chat emails use `profiles.last_chat_email_sent`.
- Invitation emails skip a second send when a `team_invitation` row already exists for that request.

### `player_joined`
Status: already authorized and deduped. `notifyOwnerPlayerJoined` re-reads the accepted request, checks membership, and inserts through the shared dedupe path. This change only adds `join_request_id` and invitation cleanup. No separate defect required a larger rewrite.

### Atomic XP claim
Status: already atomic. `claimTeamJamCompletedXp` flips `jam_completion_xp_claimed` with `WHERE jam_completion_xp_claimed = false` and the UTC day cutoff, then awards XP only for the winner. A failed award reverts the flag. No code change.

## 4. Deferred items

These need a DB migration or a behavior change and were left untouched:

- **Atomic kick.** Manage still deletes `team_members` in the browser, then updates the application row, then notifies. A partial failure can leave membership and request status out of sync. A single server action or SQL function is required.
- **Invite capacity race on accept.** `acceptJoinApplication` counts filled seats, then inserts. Two concurrent accepts can both pass the count. This needs a transactional lock or constraint.
- **32-bit `itch_id` hash.** URL imports still use `hashSlug`, a 32-bit integer hash of the jam slug. Collisions need a wider id or a dedicated slug key, which is a schema change.
- **`RESEND_API_KEY` missing in Vercel Preview.** Documented earlier: Preview cannot send mail until the key is configured there. This is an environment setting, not an app patch.

## 5. Checks

- `node scripts/test-create-team-dated.mjs`: 5/5 PASS
- `node scripts/test-create-team-insert.mjs`: 4/4 PASS
- `node scripts/test-jam-dates-optional.mjs`: 16/16 PASS
- `node scripts/test-nom-1.mjs`: PASS
- `node scripts/test-sec-6.mjs`: PASS
- `node scripts/test-u2-3.mjs`: PASS
- `node scripts/test-usage-2.mjs`: PASS
- `node scripts/test-qa-p2-s7-s9-s10.mjs`: 9/9 PASS
- `node scripts/test-s7-s9-s10-back.mjs`: 12/12 PASS
- `node scripts/test-s8-style-back.mjs`: 12/12 PASS
- `node scripts/test-jam-covers-sync.mjs`: 12/12 PASS
- `npx eslint --max-warnings 0` on touched source and test files: 0 errors, 0 warnings
- `npx tsc --noEmit`: 0 errors
- `npx next build --webpack`: PASS with placeholder Supabase env in the process only (no `.env*` files read). Without those placeholders, compile succeeded and page-data collection failed because `@supabase/ssr` requires a project URL and API key.
